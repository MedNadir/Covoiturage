import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { AppLoggerService } from '../core/logger/app-logger.service';
import {
  PaymentConfirmationRetryResult,
  PaymentService,
} from '../payment/payment.service';

type ConfirmPaymentRetryJobPayload = {
  paymentId: string;
  paymentIntentId?: string;
  stripeEventId?: string;
  stripeEventType?: string;
  trigger?: 'stripe_webhook_failed_retryable' | 'repair_scan';
  reason?: string;
};

@Processor('payment-confirmation-retry')
export class PaymentConfirmationRetryProcessor extends WorkerHost {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly logger: AppLoggerService,
  ) {
    super();
  }

  async process(job: Job<ConfirmPaymentRetryJobPayload>): Promise<void> {
    if (job.name !== 'confirm-payment') {
      this.logger.logHttp({
        event: 'payment_confirmation_retry_job_skipped',
        queue: 'payment-confirmation-retry',
        jobId: job.id,
        outcome: 'skipped_invalid_job_name',
        receivedJobName: job.name,
      });
      return;
    }

    const paymentId = job.data?.paymentId?.trim();
    const paymentIntentId = job.data?.paymentIntentId?.trim() || null;
    const stripeEventId = job.data?.stripeEventId?.trim() || null;
    const stripeEventType = job.data?.stripeEventType?.trim() || null;
    const trigger = job.data?.trigger ?? null;
    const reason = job.data?.reason?.trim() || 'unspecified';

    if (!paymentId) {
      this.logger.logHttp({
        event: 'payment_confirmation_retry_job_skipped',
        queue: 'payment-confirmation-retry',
        jobId: job.id,
        outcome: 'skipped_missing_payment_id',
        paymentIntentId,
        stripeEventId,
        stripeEventType,
        trigger,
        reason,
        attempt: job.attemptsMade + 1,
      });
      return;
    }

    this.logger.logHttp({
      event: 'payment_confirmation_retry_job_started',
      queue: 'payment-confirmation-retry',
      jobId: job.id,
      paymentId,
      paymentIntentId,
      stripeEventId,
      stripeEventType,
      trigger,
      reason,
      attempt: job.attemptsMade + 1,
    });

    try {
      const result = await this.paymentService.retryPaymentConfirmation(
        paymentId,
      );

      if (result.outcome !== 'retried') {
        this.logSkippedRetry(job, paymentId, result);
        return;
      }

      this.logger.logHttp({
        event: 'payment_confirmation_retry_job_succeeded',
        queue: 'payment-confirmation-retry',
        jobId: job.id,
        paymentId,
        paymentIntentId: result.paymentIntentId,
        stripeEventId,
        stripeEventType,
        trigger,
        reason,
        attempt: job.attemptsMade + 1,
        paymentStatus: result.paymentStatus,
        reservationStatus: result.reservationStatus,
      });
    } catch (error) {
      this.logger.logHttp({
        event: 'payment_confirmation_retry_job_failed',
        queue: 'payment-confirmation-retry',
        jobId: job.id,
        paymentId,
        paymentIntentId,
        stripeEventId,
        stripeEventType,
        trigger,
        reason,
        attempt: job.attemptsMade + 1,
        errorMessage: (error as Error).message,
      });
      this.logger.error(
        `payment_confirmation_retry_job_failed:${paymentId}`,
        (error as Error).stack,
        PaymentConfirmationRetryProcessor.name,
      );
      throw error;
    }
  }

  private logSkippedRetry(
    job: Job<ConfirmPaymentRetryJobPayload>,
    paymentId: string,
    result: Exclude<PaymentConfirmationRetryResult, { outcome: 'retried' }>,
  ): void {
    this.logger.logHttp({
      event: 'payment_confirmation_retry_job_skipped',
      queue: 'payment-confirmation-retry',
      jobId: job.id,
      paymentId,
      paymentIntentId:
        result.paymentIntentId ?? job.data.paymentIntentId?.trim() ?? null,
      stripeEventId: job.data.stripeEventId?.trim() || null,
      stripeEventType: job.data.stripeEventType?.trim() || null,
      trigger: job.data.trigger ?? null,
      reason: job.data.reason?.trim() || 'unspecified',
      attempt: job.attemptsMade + 1,
      outcome: result.outcome,
      paymentStatus: result.paymentStatus ?? null,
      reservationStatus: result.reservationStatus ?? null,
    });
  }
}
