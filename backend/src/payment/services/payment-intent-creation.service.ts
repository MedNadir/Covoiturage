import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentStatus } from '@prisma/client';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import { IdempotencyService } from '../../idempotency/idempotency.service';
import { SeatHoldService } from '../seat-hold.service';
import { PaymentStripeClientService } from './payment-stripe-client.service';
import { PaymentIntentInputService } from './payment-intent-input.service';
import { PaymentIntentPersistenceService } from './payment-intent-persistence.service';
import { CreatePaymentIntentInput } from './payment-intent.types';

@Injectable()
export class PaymentIntentCreationService {
  constructor(
    private readonly configService: ConfigService,
    private readonly logger: AppLoggerService,
    private readonly idempotencyService: IdempotencyService,
    private readonly seatHolds: SeatHoldService,
    private readonly stripeClient: PaymentStripeClientService,
    private readonly intentInput: PaymentIntentInputService,
    private readonly persistence: PaymentIntentPersistenceService,
  ) {}

  private resolveStripeCurrency(): string {
    const raw = this.configService.get<string>('STRIPE_CURRENCY', 'cad') ?? 'cad';
    return raw.trim().toLowerCase() || 'cad';
  }

  async createIntent(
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
    const trimmedKey = idempotencyKey.trim();
    if (!trimmedKey) {
      throw new BadRequestException('Idempotency-Key vide ou invalide');
    }

    const normalizedInput = await this.intentInput.normalizeCreateIntentInput(
      passengerId,
      dto,
    );

    this.logger.logHttp({
      event: 'stripe_diag_create_intent_requested',
      passengerId,
      reservationId: normalizedInput.reservationId,
      method: normalizedInput.method,
      stripeConfigured: this.stripeClient.isConfigured(),
      idempotencyKeyTail: trimmedKey.slice(-8),
    });

    const reservationSeats =
      await this.intentInput.resolveReservationSeatsForIdempotency(
        normalizedInput.reservationId,
      );
    const scope = this.intentInput.buildCreateIntentScope(
      passengerId,
      normalizedInput.reservationId,
      normalizedInput.method,
      reservationSeats,
    );

    const execution = await this.idempotencyService.execute({
      scope,
      key: trimmedKey,
      payload: normalizedInput,
      run: async () => {
        this.logger.logHttp({
          event: 'stripe_diag_create_intent_enter',
          passengerId,
          idempotencyKeyTail: trimmedKey.slice(-8),
        });

        const reservation = await this.intentInput.resolvePayableReservation(
          passengerId,
          normalizedInput.reservationId,
        );

        this.logger.logHttp({
          event: 'stripe_diag_create_intent_reservation_resolved',
          reservationId: reservation.id,
          tripId: reservation.tripId,
          seatsReserved: reservation.seatsReserved,
        });

        const existingPayment = await this.persistence.resolveExistingReservationPayment(
          reservation.id,
        );

        if (existingPayment) {
          const reusable = await this.persistence.resolveReusableInFlightPayment(
            existingPayment,
            passengerId,
            reservation.id,
          );
          if (reusable) {
            return reusable;
          }
          await this.seatHolds.cancelSeatHoldForPaymentIntent(
            existingPayment.paymentIntentId,
          );
        }

        const hold = await this.seatHolds.createSeatHoldForIntent(
          passengerId,
          reservation.tripId,
          reservation.seatsReserved,
          { alreadyReservedSeats: reservation.seatsReserved },
        );

        const amount = hold.amount;
        if (amount <= 0) {
          await this.seatHolds.releaseSeatHoldAfterIntentFailure(hold.holdId);
          throw new BadRequestException(
            'Montant de paiement invalide pour cette reservation',
          );
        }

        const timestamp = new Date().toISOString();
        const env = this.configService.get<string>('NODE_ENV') ?? 'development';
        const currency = this.resolveStripeCurrency();
        let intentId: string | null = null;

        try {
          const intent = await this.stripeClient.createPaymentIntent(
            {
              amount,
              currency,
              automatic_payment_methods: { enabled: true },
              metadata: {
                reservationId: reservation.id,
                tripId: reservation.tripId,
                seats: String(reservation.seatsReserved),
                passengerId,
                method: normalizedInput.method,
                holdId: hold.holdId,
                timestamp,
                env,
              },
            },
            { idempotencyKey: trimmedKey },
            { paymentId: existingPayment?.id, reservationId: reservation.id },
          );

          intentId = intent.id;
          await this.stripeClient.updatePaymentIntentMetadata(intent.id, {
            paymentIntentId: intent.id,
            holdId: hold.holdId,
          });

          const payment = await this.persistence.persistPaymentWithSeatHold({
            holdId: hold.holdId,
            paymentIntentId: intent.id,
            clientSecret: intent.client_secret,
            passengerId,
            tripId: reservation.tripId,
            reservationId: reservation.id,
            amount,
            currency,
            seats: reservation.seatsReserved,
            method: normalizedInput.method,
            existingPaymentId:
              existingPayment &&
              (existingPayment.status === PaymentStatus.failed ||
                existingPayment.status === PaymentStatus.cancelled ||
                existingPayment.status === PaymentStatus.refunded)
                ? existingPayment.id
                : undefined,
          });

          this.logger.logHttp({
            event: 'payment_intent_created',
            paymentId: payment.id,
            paymentIntentId: payment.paymentIntentId,
            reservationId: reservation.id,
            amount: payment.amount,
          });

          return {
            paymentId: payment.id,
            paymentIntentId: payment.paymentIntentId,
            clientSecret: payment.clientSecret,
            status: payment.status,
            amount: payment.amount,
            currency: payment.currency,
          };
        } catch (error) {
          this.logger.logHttp({
            event: 'stripe_diag_create_intent_failed',
            reservationId: normalizedInput.reservationId,
            paymentIntentId: intentId,
            errorMessage:
              error instanceof Error ? error.message : 'unknown_error',
          });

          if (intentId) {
            await this.stripeClient.safeCancelPaymentIntent(intentId);
          }
          await this.seatHolds.releaseSeatHoldAfterIntentFailure(hold.holdId);
          throw error;
        }
      },
    });

    return execution.value;
  }
}
