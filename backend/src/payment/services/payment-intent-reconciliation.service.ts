import { Injectable } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentStripeClientService } from './payment-stripe-client.service';

@Injectable()
export class PaymentIntentReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLoggerService,
    private readonly stripeClient: PaymentStripeClientService,
  ) {}

  async reconcileIntentAfterFailedCancel(paymentIntentId: string): Promise<void> {
    if (!this.stripeClient.isConfigured()) {
      this.logger.warn(
        `reconcile_skipped_stripe_not_configured:${paymentIntentId}`,
      );
      return;
    }

    let intentStatus: string;
    try {
      const intent = await this.stripeClient.retrievePaymentIntent(paymentIntentId);
      intentStatus = intent.status;
    } catch (err) {
      this.logger.warn(
        `reconcile_retrieve_failed:${paymentIntentId}:${this.extractErrorMessage(err)}`,
      );
      return;
    }

    if (intentStatus !== 'succeeded') {
      this.logger.log(
        `reconcile_no_action:${paymentIntentId}:stripe_status=${intentStatus}`,
      );
      return;
    }

    const payment = await this.prisma.payment.findUnique({
      where: { paymentIntentId },
      select: { id: true, paymentIntentId: true, status: true, refundId: true },
    });

    if (!payment) {
      this.logger.warn(`reconcile_payment_not_found:${paymentIntentId}`);
      return;
    }

    if (
      payment.status === PaymentStatus.refunded ||
      payment.status === PaymentStatus.refunding ||
      payment.refundId
    ) {
      return;
    }

    if (payment.status !== PaymentStatus.succeeded) {
      await this.prisma.payment.updateMany({
        where: {
          id: payment.id,
          status: { notIn: [PaymentStatus.succeeded, PaymentStatus.refunded] },
        },
        data: { status: PaymentStatus.succeeded },
      });
    }

    this.logger.warn(
      `manual_refund_review_required:${payment.id}:${payment.paymentIntentId}:cancel_failed_but_stripe_succeeded`,
    );
    this.logger.logHttp({
      event: 'payment_manual_refund_review_required',
      paymentId: payment.id,
      paymentIntentId: payment.paymentIntentId,
      reason: 'cancel_failed_but_stripe_succeeded',
    });
  }

  private extractErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'message' in error &&
      typeof (error as { message?: unknown }).message === 'string'
    ) {
      return (error as { message: string }).message;
    }
    return '';
  }
}
