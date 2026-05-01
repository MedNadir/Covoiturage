import {
  forwardRef,
  Inject,
  Injectable,
} from '@nestjs/common';
import Stripe from 'stripe';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { PaymentService } from '../payment/payment.service';
import { StripeService } from '../stripe/stripe.service';

@Injectable()
export class ReservationPaymentBridgeService {
  constructor(
    private readonly stripeService: StripeService,
    @Inject(forwardRef(() => PaymentService))
    private readonly paymentService: PaymentService,
    private readonly logger: AppLoggerService,
  ) {}

  async cancelStripePaymentIntent(paymentIntentId: string): Promise<boolean> {
    if (!this.stripeService.isConfigured()) {
      this.logger.warn(
        `payment_intent_cancel_skipped_stripe_not_configured:${paymentIntentId}`,
      );
      return false;
    }

    try {
      await this.stripeService.getClient()!.paymentIntents.cancel(paymentIntentId);
      return true;
    } catch (error) {
      const stripeError = error as Stripe.StripeRawError;
      if (stripeError.code === 'payment_intent_unexpected_state') {
        try {
          await this.paymentService.reconcileIntentAfterFailedCancel(paymentIntentId);
        } catch (reconcileError) {
          this.logger.warn(
            `payment_intent_reconcile_failed:${paymentIntentId}:${(reconcileError as Error).message}`,
          );
        }
      }
      this.logger.warn(
        `payment_intent_cancel_failed:${paymentIntentId}:${stripeError.message}`,
      );
      return false;
    }
  }
}
