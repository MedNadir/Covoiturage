import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

type CancelPaymentIntentPayload = {
  paymentId: string;
  paymentIntentId: string;
  reason: 'reservation_cancelled' | 'reservation_expired';
};

type ConfirmPaymentRetryPayload = {
  paymentId: string;
  paymentIntentId?: string;
  stripeEventId?: string;
  stripeEventType?: string;
  trigger?: 'stripe_webhook_failed_retryable' | 'repair_scan';
  reason?: string;
};

@Injectable()
export class PaymentRecoveryService {
  constructor(
    @InjectQueue('payment-recovery')
    private readonly cancelIntentQueue: Queue,
    @InjectQueue('payment-confirmation-retry')
    private readonly confirmationRetryQueue: Queue,
  ) {}

  async enqueueCancelPaymentIntent(
    payload: CancelPaymentIntentPayload,
  ): Promise<void> {
    await this.cancelIntentQueue.add(
      'cancel-payment-intent',
      payload,
      {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 30000,
        },
        removeOnComplete: true,
        removeOnFail: false,
      },
    );
  }

  async enqueuePaymentConfirmationRetry(
    payload: ConfirmPaymentRetryPayload,
  ): Promise<void> {
    const paymentId = payload.paymentId?.trim();
    if (!paymentId) {
      return;
    }

    const paymentIntentId = payload.paymentIntentId?.trim() || undefined;
    const stripeEventId = payload.stripeEventId?.trim() || undefined;
    const stripeEventType = payload.stripeEventType?.trim() || undefined;
    const reason = payload.reason?.trim() || undefined;
    const jobScope = stripeEventId ?? 'scan';

    await this.confirmationRetryQueue.add(
      'confirm-payment',
      {
        ...payload,
        paymentId,
        paymentIntentId,
        stripeEventId,
        stripeEventType,
        reason,
      },
      {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 30000,
        },
        removeOnComplete: {
          age: 3600,
          count: 1000,
        },
        removeOnFail: false,
        jobId: `confirm-payment:${paymentId}:${jobScope}`,
      },
    );
  }
}
