import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import {
  CircuitBreaker,
  CircuitBreakerOpenError,
} from '../../common/resilience/circuit-breaker';
import { StripeService } from '../../stripe/stripe.service';
import Stripe from 'stripe';

const STRIPE_MAX_RETRY_ATTEMPTS = 3;
const STRIPE_RETRY_BACKOFF_MS = [500, 1000, 2000] as const;

type StripeCriticalOperation =
  | 'createPaymentIntent'
  | 'retrievePaymentIntent'
  | 'cancelPaymentIntent'
  | 'createRefund'
  | 'updatePaymentIntentMetadata';

@Injectable()
export class PaymentStripeClientService {
  private stripeFailures = 0;
  private readonly stripeBreaker = new CircuitBreaker('stripe', {
    failureThreshold: 8,
    cooldownMs: 30_000,
  });

  constructor(
    private readonly stripeService: StripeService,
    private readonly logger: AppLoggerService,
  ) {}

  private get stripe(): Stripe | null {
    return this.stripeService.getClient();
  }

  isConfigured(): boolean {
    return this.stripe !== null;
  }

  async createPaymentIntent(
    params: Stripe.PaymentIntentCreateParams,
    options?: Stripe.RequestOptions,
    context?: { paymentId?: string; reservationId?: string },
  ): Promise<Stripe.PaymentIntent> {
    return this.executeStripeCriticalCallWithRetry({
      operation: 'createPaymentIntent',
      paymentId: context?.paymentId,
      reservationId: context?.reservationId,
      run: () => this.requireStripe().paymentIntents.create(params, options),
    });
  }

  async retrievePaymentIntent(
    paymentIntentId: string,
    context?: { paymentId?: string; reservationId?: string },
    params?: Stripe.PaymentIntentRetrieveParams,
  ): Promise<Stripe.PaymentIntent> {
    return this.executeStripeCriticalCallWithRetry({
      operation: 'retrievePaymentIntent',
      paymentId: context?.paymentId,
      reservationId: context?.reservationId,
      paymentIntentId,
      run: () =>
        this.withTimeout(
          this.requireStripe().paymentIntents.retrieve(paymentIntentId, params),
        ),
    });
  }

  async cancelPaymentIntent(paymentIntentId: string): Promise<void> {
    await this.executeStripeCriticalCallWithRetry({
      operation: 'cancelPaymentIntent',
      paymentIntentId,
      run: () => this.requireStripe().paymentIntents.cancel(paymentIntentId),
    });
  }

  async safeCancelPaymentIntent(paymentIntentId: string): Promise<void> {
    if (!this.isConfigured()) {
      return;
    }

    try {
      await this.cancelPaymentIntent(paymentIntentId);
    } catch (error) {
      this.logger.warn(
        `payment_intent_cancel_failed:${paymentIntentId}:${this.extractErrorMessage(error)}`,
      );
    }
  }

  async updatePaymentIntentMetadata(
    paymentIntentId: string,
    metadata: Stripe.MetadataParam,
  ): Promise<void> {
    await this.executeStripeCriticalCallWithRetry({
      operation: 'updatePaymentIntentMetadata',
      paymentIntentId,
      run: () =>
        this.requireStripe().paymentIntents.update(paymentIntentId, { metadata }),
    });
  }

  async createRefund(
    params: Stripe.RefundCreateParams,
    context?: { paymentId?: string; paymentIntentId?: string },
    requestOptions?: Stripe.RequestOptions,
  ): Promise<Stripe.Refund> {
    return this.executeStripeCriticalCallWithRetry({
      operation: 'createRefund',
      paymentId: context?.paymentId,
      paymentIntentId: context?.paymentIntentId,
      run: () => this.requireStripe().refunds.create(params, requestOptions),
    });
  }

  private requireStripe(): Stripe {
    const client = this.stripe;
    if (!client) {
      throw new BadRequestException('Stripe non configure (STRIPE_SECRET_KEY)');
    }
    return client;
  }

  private async executeStripeCriticalCallWithRetry<T>(params: {
    operation: StripeCriticalOperation;
    paymentId?: string;
    paymentIntentId?: string;
    reservationId?: string;
    run: () => Promise<T>;
  }): Promise<T> {
    this.assertStripeAvailable();

    let lastError: unknown;
    const maxAttempts = STRIPE_MAX_RETRY_ATTEMPTS + 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const result = await this.stripeBreaker.exec(() => params.run());
        this.stripeFailures = 0;
        return result;
      } catch (error) {
        if (error instanceof CircuitBreakerOpenError) {
          this.logger.logHttp({
            event: 'stripe_circuit_open_short_circuit',
            operation: params.operation,
            paymentId: params.paymentId ?? null,
            paymentIntentId: params.paymentIntentId ?? null,
          });
          throw new ServiceUnavailableException(
            'Stripe temporairement indisponible (circuit ouvert)',
          );
        }
        lastError = error;
        this.stripeFailures += 1;

        const retryable = this.isRetryableStripeError(error);
        const code = this.extractStripeErrorCode(error);
        const statusCode = this.extractStripeStatusCode(error);

        this.logger.logHttp({
          event: 'stripe_operation_error',
          operation: params.operation,
          paymentId: params.paymentId ?? null,
          paymentIntentId: params.paymentIntentId ?? null,
          reservationId: params.reservationId ?? null,
          code,
          statusCode,
          message: this.extractErrorMessage(error),
          attempt,
          maxAttempts,
          maxRetries: STRIPE_MAX_RETRY_ATTEMPTS,
          retryable,
        });

        if (!retryable || attempt > STRIPE_MAX_RETRY_ATTEMPTS) {
          throw error;
        }

        const delayMs =
          STRIPE_RETRY_BACKOFF_MS[attempt - 1] ??
          STRIPE_RETRY_BACKOFF_MS[STRIPE_RETRY_BACKOFF_MS.length - 1];

        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Echec Stripe apres retries');
  }

  private assertStripeAvailable(): void {
    if (this.stripeFailures > 10) {
      throw new ServiceUnavailableException(
        'Stripe temporairement indisponible',
      );
    }
  }

  private async withTimeout<T>(promise: Promise<T>, ms = 5000): Promise<T> {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error('Stripe timeout')), ms),
      ),
    ]);
  }

  private isRetryableStripeError(error: unknown): boolean {
    const statusCode = this.extractStripeStatusCode(error);
    if (statusCode !== null && statusCode >= 500) {
      return true;
    }

    const code = this.extractStripeErrorCode(error);
    if (
      code &&
      /^(ECONNRESET|ETIMEDOUT|ECONNABORTED|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|api_connection_error|network_error)$/i.test(
        code,
      )
    ) {
      return true;
    }

    const message = this.extractErrorMessage(error);
    return /timeout|timed out|network|connection|socket hang up|econnreset|etimedout|eai_again|enotfound/i.test(
      message,
    );
  }

  private extractStripeErrorCode(error: unknown): string | null {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof (error as { code?: unknown }).code === 'string'
    ) {
      return (error as { code: string }).code;
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'type' in error &&
      typeof (error as { type?: unknown }).type === 'string'
    ) {
      return (error as { type: string }).type;
    }

    return null;
  }

  private extractStripeStatusCode(error: unknown): number | null {
    if (
      typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
    ) {
      return (error as { statusCode: number }).statusCode;
    }

    return null;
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
