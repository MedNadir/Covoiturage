import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PaymentStatus, ReservationStatus } from '@prisma/client';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { PaymentRecoveryService } from '../payment-recovery/payment-recovery.service';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentService } from './payment.service';

const PAYMENT_REPAIR_SCAN_GRACE_MS = 5 * 60 * 1000;
const IN_FLIGHT_PAYMENT_STATUSES: PaymentStatus[] = [
  PaymentStatus.pending,
  PaymentStatus.processing,
  PaymentStatus.requires_action,
];

@Injectable()
export class PaymentReconciliationService implements OnModuleInit, OnModuleDestroy {
  private reconciliationTimer: NodeJS.Timeout | null = null;
  private reconciliationRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly logger: AppLoggerService,
    private readonly paymentRecoveryService: PaymentRecoveryService,
    private readonly paymentService: PaymentService,
  ) {}

  private isScheduledWorkDisabled(): boolean {
    const nodeEnv =
      this.configService.get<string>('NODE_ENV') ?? process.env.NODE_ENV;
    const disabled =
      this.configService.get<string>('DISABLE_SCHEDULES') ??
      process.env.DISABLE_SCHEDULES;

    return nodeEnv === 'test' || disabled === 'true';
  }

  onModuleInit(): void {
    if (this.isScheduledWorkDisabled()) {
      this.logger.logHttp({
        event: 'payment_reconciliation_disabled',
        reason: 'test_or_env_flag',
      });
      return;
    }

    const intervalMs =
      this.configService.get<number>(
        'PAYMENT_RECONCILIATION_INTERVAL_MS',
        120_000,
      ) ?? 120_000;

    if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
      this.logger.logHttp({
        event: 'payment_reconciliation_disabled',
        intervalMs,
      });
      return;
    }

    this.reconciliationTimer = setInterval(() => {
      void this.runPaymentReconciliationCycle();
    }, intervalMs);

    this.reconciliationTimer.unref();
    void this.runPaymentReconciliationCycle();
  }

  onModuleDestroy(): void {
    if (this.reconciliationTimer) {
      clearInterval(this.reconciliationTimer);
      this.reconciliationTimer = null;
    }
  }

  async reconcileSucceededPaymentsWithoutReservation(
    limit = 100,
  ): Promise<{ scanned: number; recovered: number; failed: number }> {
    const safeLimit =
      Number.isInteger(limit) && limit > 0 ? Math.min(limit, 500) : 100;

    const candidates = await this.prisma.payment.findMany({
      where: {
        status: PaymentStatus.succeeded,
        OR: [
          {
            reservationId: null,
          },
          {
            reservationId: { not: null },
            reservation: {
              // ReservationStatus.ACCEPTED (legacy) n'est plus scanné: aucun
              // code ne l'écrit et la migration D3 a purgé la base.
              status: 'ACCEPTED_PAYMENT_PENDING' as ReservationStatus,
            },
          },
        ],
      },
      select: {
        id: true,
        paymentIntentId: true,
      },
      orderBy: { updatedAt: 'asc' },
      take: safeLimit,
    });

    let recovered = 0;
    let failed = 0;

    for (const candidate of candidates) {
      try {
        const paymentIntentId = candidate.paymentIntentId?.trim();
        if (!paymentIntentId) {
          failed += 1;
          continue;
        }

        await this.paymentService.withPaymentIntentProcessingLock(
          paymentIntentId,
          async () => {
            await this.paymentService.ensureReservationForPayment(candidate.id);
          },
        );

        const refreshed = await this.prisma.payment.findUnique({
          where: { id: candidate.id },
          select: {
            reservationId: true,
            reservation: {
              select: {
                status: true,
              },
            },
          },
        });

        if (
          refreshed?.reservationId &&
          refreshed.reservation?.status === ReservationStatus.CONFIRMED
        ) {
          recovered += 1;
        }
      } catch (error) {
        failed += 1;
        this.logger.error(
          'payment_reconciliation_failed',
          (error as Error).stack,
          PaymentReconciliationService.name,
        );
      }
    }

    return {
      scanned: candidates.length,
      recovered,
      failed,
    };
  }

  async reconcileCancelledReservationsWithLivePaymentIntents(
    limit = 100,
  ): Promise<{ scanned: number; recovered: number; failed: number }> {
    const safeLimit =
      Number.isInteger(limit) && limit > 0 ? Math.min(limit, 500) : 100;

    const candidates = await this.prisma.payment.findMany({
      where: {
        status: { in: IN_FLIGHT_PAYMENT_STATUSES },
        reservation: {
          status: ReservationStatus.CANCELLED,
        },
      },
      select: {
        id: true,
        paymentIntentId: true,
      },
      orderBy: { updatedAt: 'asc' },
      take: safeLimit,
    });

    let recovered = 0;
    let failed = 0;

    for (const candidate of candidates) {
      const paymentIntentId = candidate.paymentIntentId?.trim();
      if (!paymentIntentId) {
        failed += 1;
        continue;
      }

      try {
        await this.paymentService.withPaymentIntentProcessingLock(
          paymentIntentId,
          async () => {
            await this.paymentService.cancelIntent(paymentIntentId);

            await this.prisma.payment.updateMany({
              where: {
                id: candidate.id,
                status: { in: IN_FLIGHT_PAYMENT_STATUSES },
              },
              data: { status: PaymentStatus.cancelled },
            });
          },
        );

        const refreshed = await this.prisma.payment.findUnique({
          where: { id: candidate.id },
          select: { status: true },
        });

        if (refreshed && !IN_FLIGHT_PAYMENT_STATUSES.includes(refreshed.status)) {
          recovered += 1;
        }
      } catch (error) {
        failed += 1;
        try {
          await this.paymentService.reconcileIntentAfterFailedCancel(paymentIntentId);
        } catch {
          // keep reconciliation retryable and resilient
        }
        this.logger.error(
          'payment_cancelled_reservation_reconciliation_failed',
          (error as Error).stack,
          PaymentReconciliationService.name,
        );
      }
    }

    return {
      scanned: candidates.length,
      recovered,
      failed,
    };
  }

  async scanAndRepairInconsistentPayments(): Promise<void> {
    const graceCutoff = new Date(Date.now() - PAYMENT_REPAIR_SCAN_GRACE_MS);

    const candidates = await this.prisma.payment.findMany({
      where: {
        status: PaymentStatus.succeeded,
        reservationId: { not: null },
        updatedAt: { lt: graceCutoff },
        reservation: {
          status: {
            not: ReservationStatus.CONFIRMED,
          },
        },
      },
      include: {
        reservation: {
          select: {
            status: true,
          },
        },
      },
      orderBy: { updatedAt: 'asc' },
    });

    const found = candidates.length;
    let sentToRetry = 0;

    for (const candidate of candidates) {
      const paymentIntentId = candidate.paymentIntentId?.trim();

      try {
        await this.paymentRecoveryService.enqueuePaymentConfirmationRetry({
          paymentId: candidate.id,
          paymentIntentId,
          trigger: 'repair_scan',
          reason: 'auto_detected_inconsistency',
        });
        sentToRetry += 1;
      } catch {
        // keep batch resilient if one enqueue fails
      }
    }

    this.logger.logHttp({
      event: 'payment_repair_scan_cycle',
      inconsistentPaymentsDetected: found,
      sentToRetry,
    });
  }

  @Cron('*/5 * * * *')
  async handlePaymentRepairScan(): Promise<void> {
    if (this.isScheduledWorkDisabled()) {
      return;
    }

    await this.scanAndRepairInconsistentPayments();
  }

  private async runPaymentReconciliationCycle(): Promise<void> {
    if (this.reconciliationRunning) {
      return;
    }

    this.reconciliationRunning = true;
    try {
      const batchSize =
        this.configService.get<number>(
          'PAYMENT_RECONCILIATION_BATCH_SIZE',
          100,
        ) ?? 100;

      const result = await this.reconcileSucceededPaymentsWithoutReservation(
        batchSize,
      );
      const cancelledReservationResult =
        await this.reconcileCancelledReservationsWithLivePaymentIntents(
          batchSize,
        );

      if (
        result.scanned > 0 ||
        result.failed > 0 ||
        cancelledReservationResult.scanned > 0 ||
        cancelledReservationResult.failed > 0
      ) {
        this.logger.logHttp({
          event: 'payment_reconciliation_cycle',
          scanned: result.scanned,
          recovered: result.recovered,
          failed: result.failed,
          cancelledReservationScanned: cancelledReservationResult.scanned,
          cancelledReservationRecovered: cancelledReservationResult.recovered,
          cancelledReservationFailed: cancelledReservationResult.failed,
        });
      }
    } catch (error) {
      this.logger.error(
        'payment_reconciliation_cycle_failed',
        (error as Error).stack,
        PaymentReconciliationService.name,
      );
    } finally {
      this.reconciliationRunning = false;
    }
  }
}
