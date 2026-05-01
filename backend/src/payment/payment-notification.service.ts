import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { UsersService } from '../users/users.service';
import { AppLoggerService } from '../core/logger/app-logger.service';

@Injectable()
export class PaymentNotificationService {
  private static readonly NOTIFICATION_MAX_ATTEMPTS = 2;
  private static readonly RETRY_DELAY_MS = 150;

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly realtime: RealtimeGateway,
    private readonly logger: AppLoggerService,
  ) {}

  async notifyDriverPaymentConfirmed(
    reservationId: string,
    emitRealtime: boolean,
  ): Promise<void> {
    try {
      const reservation = await this.prisma.reservation.findUnique({
        where: { id: reservationId },
        select: {
          passenger: {
            select: {
              firstName: true,
              lastName: true,
              email: true,
            },
          },
          trip: {
            select: {
              id: true,
              driverId: true,
            },
          },
        },
      });

      if (!reservation?.trip.driverId || !reservation.passenger) {
        return;
      }

      const passengerName =
        [reservation.passenger.firstName, reservation.passenger.lastName]
          .filter(Boolean)
          .join(' ')
          .trim() || reservation.passenger.email;

      await this.notifyWithRetry({
        userId: reservation.trip.driverId,
        reservationId,
        notificationType: 'payment',
        title: 'Paiement confirme',
        message: `${passengerName} a paye sa reservation`,
        actionUrl: '/dashboard',
      });

      if (emitRealtime) {
        await this.realtime.emitToUser(reservation.trip.driverId, 'notification', {
          type: 'payment_confirmed',
          reservationId,
        });
      }
    } catch (error) {
      this.logger.warn(
        `payment_confirmed_notification_failed:${reservationId}:${(error as Error).message}`,
      );
    }
  }

  async notifyPassengerPaymentSucceeded(
    reservationId: string,
    emitRealtime: boolean,
  ): Promise<void> {
    try {
      const reservation = await this.prisma.reservation.findUnique({
        where: { id: reservationId },
        select: {
          passengerId: true,
          tripId: true,
        },
      });

      if (!reservation?.passengerId) {
        return;
      }

      await this.notifyWithRetry({
        userId: reservation.passengerId,
        reservationId,
        notificationType: 'payment',
        title: 'Paiement reussi',
        message: 'Votre paiement a ete confirme',
        actionUrl: `/dashboard?tripId=${reservation.tripId}`,
      });

      if (emitRealtime) {
        await this.realtime.emitToUser(reservation.passengerId, 'notification', {
          type: 'payment_confirmed',
          reservationId,
        });
      }
    } catch (error) {
      this.logger.warn(
        `payment_success_notification_failed:${reservationId}:${(error as Error).message}`,
      );
    }
  }

  async notifyPassengerPaymentRefunded(
    reservationId: string,
    emitRealtime: boolean,
  ): Promise<void> {
    await this.notifyPassengerRefundEvent(reservationId, emitRealtime, {
      title: 'Paiement rembourse',
      message: 'Votre paiement a ete rembourse automatiquement',
      realtimeType: 'payment_refunded',
      failureLogPrefix: 'payment_refund_notification_failed',
    });
  }

  async notifyPassengerRefundInProgress(
    reservationId: string,
    emitRealtime: boolean,
  ): Promise<void> {
    await this.notifyPassengerRefundEvent(reservationId, emitRealtime, {
      title: 'Remboursement en traitement',
      message:
        'Votre reservation a expire avant la confirmation. Le remboursement est en cours de traitement.',
      realtimeType: 'payment_refund_in_progress',
      failureLogPrefix: 'payment_refund_in_progress_notification_failed',
    });
  }

  private async notifyPassengerRefundEvent(
    reservationId: string,
    emitRealtime: boolean,
    copy: {
      title: string;
      message: string;
      realtimeType: string;
      failureLogPrefix: string;
    },
  ): Promise<void> {
    try {
      const reservation = await this.prisma.reservation.findUnique({
        where: { id: reservationId },
        select: { passengerId: true, tripId: true },
      });

      if (!reservation?.passengerId) {
        return;
      }

      await this.notifyWithRetry({
        userId: reservation.passengerId,
        reservationId,
        notificationType: 'payment',
        title: copy.title,
        message: copy.message,
        actionUrl: `/dashboard?tripId=${reservation.tripId}`,
      });

      if (emitRealtime) {
        await this.realtime.emitToUser(reservation.passengerId, 'notification', {
          type: copy.realtimeType,
          reservationId,
        });
      }
    } catch (error) {
      this.logger.warn(
        `${copy.failureLogPrefix}:${reservationId}:${(error as Error).message}`,
      );
    }
  }

  private async notifyWithRetry(input: {
    userId: string;
    reservationId: string;
    notificationType: 'payment';
    title: string;
    message: string;
    actionUrl: string;
  }): Promise<void> {
    for (
      let attempt = 1;
      attempt <= PaymentNotificationService.NOTIFICATION_MAX_ATTEMPTS;
      attempt += 1
    ) {
      try {
        await this.usersService.createNotificationForUser(input.userId, {
          type: input.notificationType,
          title: input.title,
          message: input.message,
          actionUrl: input.actionUrl,
        });
        return;
      } catch (error) {
        const retryable = this.isRetryableNotificationError(error);
        this.logger.logHttp({
          event: 'notification_delivery_attempt_failed',
          domain: 'payment',
          reservationId: input.reservationId,
          userId: input.userId,
          notificationType: input.notificationType,
          attempt,
          maxAttempts: PaymentNotificationService.NOTIFICATION_MAX_ATTEMPTS,
          retryable,
          errorMessage: (error as Error).message,
        });

        if (
          !retryable ||
          attempt === PaymentNotificationService.NOTIFICATION_MAX_ATTEMPTS
        ) {
          this.logger.warn(
            `notification_delivery_failed:payment:${input.reservationId}:${input.userId}:${(error as Error).message}`,
          );
          return;
        }

        await this.sleep(PaymentNotificationService.RETRY_DELAY_MS * attempt);
      }
    }
  }

  private isRetryableNotificationError(error: unknown): boolean {
    const prismaCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';

    if (['P1001', 'P1002', 'P1017', 'P2024', 'P2034'].includes(prismaCode)) {
      return true;
    }

    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'object' &&
            error !== null &&
            'message' in error &&
            typeof (error as { message?: unknown }).message === 'string'
          ? (error as { message: string }).message
          : '';

    return /timeout|temporar|network|connection|econnreset|etimedout/i.test(
      message,
    );
  }

  private async sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}
