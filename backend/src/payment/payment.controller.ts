import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  HttpException,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { AppErrorCode } from '../common/errors/app-error-codes';
import { AppException } from '../common/errors/app-exception';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { PaymentService } from './payment.service';
import { PaymentWebhookService } from './payment-webhook.service';
import { CreatePaymentIntentDto } from './dto/create-payment-intent.dto';

const ONE_MINUTE_MS = 60_000;
const SENSITIVE_PAYMENT_WRITE_THROTTLE = {
  limit: 30,
  ttl: ONE_MINUTE_MS,
} as const;

/**
 * PaymentController
 *
 * Rôle :
 *   Endpoints HTTP des paiements (côté passager + webhook Stripe).
 *
 * Endpoints clés :
 *   - POST /payments/intents      → crée un PaymentIntent Stripe + SeatHold.
 *   - POST /payments/:id/confirm  → confirme côté serveur après le paiement client.
 *   - POST /payments/webhook      → endpoint signé par Stripe (Public, no JWT).
 *
 * Sécurité :
 *   - Le webhook est `@Public()` mais validé par signature Stripe dans le service.
 *   - Throttling renforcé sur les écritures sensibles (limit 30/min/IP).
 *   - Header `idempotency-key` requis pour la création d'intent (anti double-clic).
 */
@Controller('payments')
export class PaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly paymentWebhookService: PaymentWebhookService,
    private readonly logger: AppLoggerService,
  ) {}

  @Post('intents')
  @Throttle({ default: SENSITIVE_PAYMENT_WRITE_THROTTLE })
  @HttpCode(HttpStatus.OK)
  async createIntent(
    @Body() dto: CreatePaymentIntentDto,
    @Req() req: { user: { sub: string } },
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<{
    paymentId: string;
    paymentIntentId: string;
    clientSecret: string | null;
    status: string;
    amount: number;
    currency: string;
  }> {
    const trimmedIdempotencyKey = idempotencyKey?.trim();
    this.logger.logHttp({
      event: 'payment_diag_create_intent_entry',
      userId: req.user.sub,
      reservationId: dto?.reservationId ?? null,
      idempotencyKeyPresent: Boolean(trimmedIdempotencyKey),
      idempotencyKeyTail: trimmedIdempotencyKey
        ? trimmedIdempotencyKey.slice(-8)
        : null,
    });

    if (!idempotencyKey || !idempotencyKey.trim()) {
      throw new AppException(
        AppErrorCode.MISSING_IDEMPOTENCY_KEY,
        "En-tête Idempotency-Key requis pour la création d'intentions de paiement",
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      return await this.paymentService.createIntent(
        req.user.sub,
        dto,
        trimmedIdempotencyKey!,
      );
    } catch (error) {
      this.logger.logHttp({
        event: 'payment_diag_create_intent_error',
        userId: req.user.sub,
        reservationId: dto?.reservationId ?? null,
        idempotencyKeyPresent: Boolean(trimmedIdempotencyKey),
        statusCode:
          error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR,
        errorMessage: error instanceof Error ? error.message : 'unknown_error',
      });
      throw error;
    }
  }

  @Get('me/history')
  @HttpCode(HttpStatus.OK)
  getMine(@Req() req: { user: { sub: string } }) {
    return this.paymentService.getMine(req.user.sub);
  }

  @Get('me/for-reservation/:reservationId')
  @HttpCode(HttpStatus.OK)
  getForReservation(
    @Param('reservationId', new ParseUUIDPipe({ version: '4' }))
    reservationId: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.paymentService.getForReservation(req.user.sub, reservationId);
  }

  @Get(':paymentId')
  @HttpCode(HttpStatus.OK)
  getById(
    @Param('paymentId', new ParseUUIDPipe({ version: '4' })) paymentId: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.paymentService.getById(paymentId, req.user.sub);
  }

  @Post(':paymentId/confirm')
  @Throttle({ default: SENSITIVE_PAYMENT_WRITE_THROTTLE })
  @HttpCode(HttpStatus.OK)
  confirmPayment(
    @Param('paymentId', new ParseUUIDPipe({ version: '4' })) paymentId: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.paymentService.confirmPayment(paymentId, req.user.sub);
  }

  @Public()
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  webhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('stripe-signature') signature?: string,
  ) {
    if (!req.rawBody || req.rawBody.length === 0) {
      this.logger.logHttp({
        event: 'stripe_webhook_missing_raw_body',
        signaturePresent: Boolean(signature),
      });
      throw new BadRequestException(
        'Webhook Stripe invalide: corps brut absent',
      );
    }
    return this.paymentWebhookService.handleWebhook(req.rawBody, signature);
  }
}
