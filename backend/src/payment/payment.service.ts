import { Injectable } from '@nestjs/common';
import { PaymentStatus, ReservationStatus } from '@prisma/client';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { CreatePaymentIntentDto } from './dto/create-payment-intent.dto';
import { PaymentConfirmationService, type PaymentConfirmationRetryResult } from './payment-confirmation.service';
import { PaymentIntentService } from './payment-intent.service';
import { PaymentLockService } from './payment-lock.service';
import { PaymentReadService, type PaymentRecordDto } from './payment-read.service';

export type WebhookProcessingOutcome =
  | 'processing'
  | 'processed'
  | 'failed_retryable'
  | 'failed_terminal';

type LegacyCreatePaymentIntentPayload = {
  tripId?: string;
  seats?: number;
  method?: CreatePaymentIntentDto['method'];
};

type CreatePaymentIntentInput =
  | CreatePaymentIntentDto
  | LegacyCreatePaymentIntentPayload;

@Injectable()
export class PaymentService {
  constructor(
    private readonly paymentIntentService: PaymentIntentService,
    private readonly paymentReadService: PaymentReadService,
    private readonly paymentConfirmationService: PaymentConfirmationService,
    private readonly paymentLockService: PaymentLockService,
    private readonly logger: AppLoggerService,
  ) {}

  createIntent(
    passengerId: string,
    dto: CreatePaymentIntentInput,
    idempotencyKey: string,
  ): Promise<{
    paymentId: string;
    paymentIntentId: string;
    clientSecret: string | null;
    status: string;
    amount: number;
    currency: string;
  }> {
    return this.paymentIntentService.createIntent(
      passengerId,
      dto,
      idempotencyKey,
    );
  }

  getById(paymentId: string, userId: string): Promise<PaymentRecordDto> {
    return this.paymentReadService.getById(paymentId, userId);
  }

  getMine(userId: string): Promise<PaymentRecordDto[]> {
    return this.paymentReadService.getMine(userId);
  }

  getForReservation(
    passengerId: string,
    reservationId: string,
  ): Promise<{
    paymentId: string;
    paymentIntentId: string;
    status: PaymentStatus;
    clientSecret: string | null;
  } | null> {
    return this.paymentReadService.getForReservation(passengerId, reservationId);
  }

  confirmPayment(
    paymentId: string,
    userId: string,
  ): Promise<{
    payment: PaymentRecordDto;
    reservation: { id: string; status: ReservationStatus } | null;
  }> {
    return this.paymentConfirmationService.confirmPayment(paymentId, userId);
  }

  retryPaymentConfirmation(
    paymentId: string,
  ): Promise<PaymentConfirmationRetryResult> {
    return this.paymentConfirmationService.retryPaymentConfirmation(paymentId);
  }

  cancelIntent(paymentIntentId: string): Promise<void> {
    return this.paymentIntentService.cancelIntent(paymentIntentId);
  }

  reconcileIntentAfterFailedCancel(paymentIntentId: string): Promise<void> {
    return this.paymentIntentService.reconcileIntentAfterFailedCancel(
      paymentIntentId,
    );
  }

  ensureReservationForPayment(
    paymentId: string,
    options?: { emitRealtime?: boolean },
  ): Promise<void> {
    return this.paymentConfirmationService.ensureReservationForPayment(
      paymentId,
      options,
    );
  }

  withPaymentIntentProcessingLock<T>(
    paymentIntentId: string,
    run: () => Promise<T>,
  ): Promise<T> {
    return this.paymentLockService.withPaymentIntentProcessingLock(
      paymentIntentId,
      run,
    );
  }

  logPaymentDecision(params: {
    stage: string;
    decision: string;
    paymentIntentId?: string | null;
    stripeEventId?: string;
    stripeEventType?: string;
    reason?: string;
    metadata?: Record<string, unknown>;
  }): void {
    this.logger.logHttp({
      event: 'payment_decision',
      stage: params.stage,
      decision: params.decision,
      paymentIntentId: params.paymentIntentId ?? null,
      stripeEventId: params.stripeEventId,
      stripeEventType: params.stripeEventType,
      reason: params.reason,
      ...(params.metadata ?? {}),
    });
  }
}

export type { PaymentConfirmationRetryResult };
