import { ConflictException, Injectable } from '@nestjs/common';
import { Payment, PaymentStatus, SeatHoldStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreatePaymentIntentDto } from '../dto/create-payment-intent.dto';
import { PaymentStripeClientService } from './payment-stripe-client.service';

@Injectable()
export class PaymentIntentPersistenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stripeClient: PaymentStripeClientService,
  ) {}

  resolveExistingReservationPayment(reservationId: string): Promise<Payment | null> {
    return this.prisma.payment.findUnique({
      where: { reservationId },
    });
  }

  async resolveReusableInFlightPayment(
    existingPayment: Payment,
    passengerId: string,
    reservationId: string,
  ): Promise<{
    paymentId: string;
    paymentIntentId: string;
    clientSecret: string | null;
    status: string;
    amount: number;
    currency: string;
  } | null> {
    if (existingPayment.payerId !== passengerId) {
      throw new ConflictException(
        'Cette reservation est deja associee a un autre paiement',
      );
    }

    if (this.isPaymentInFlightStatus(existingPayment.status)) {
      let clientSecret = existingPayment.clientSecret;
      if (
        existingPayment.status === PaymentStatus.requires_action &&
        !clientSecret
      ) {
        const intent = await this.stripeClient.retrievePaymentIntent(
          existingPayment.paymentIntentId,
          { paymentId: existingPayment.id, reservationId },
        );
        clientSecret = intent.client_secret ?? null;
        if (clientSecret) {
          await this.prisma.payment.updateMany({
            where: {
              id: existingPayment.id,
              status: PaymentStatus.requires_action,
              clientSecret: null,
            },
            data: { clientSecret },
          });
        }
      }

      return {
        paymentId: existingPayment.id,
        paymentIntentId: existingPayment.paymentIntentId,
        clientSecret,
        status: existingPayment.status,
        amount: existingPayment.amount,
        currency: existingPayment.currency,
      };
    }

    if (existingPayment.status === PaymentStatus.succeeded) {
      throw new ConflictException('Cette reservation est deja payee');
    }

    if (
      existingPayment.status !== PaymentStatus.failed &&
      existingPayment.status !== PaymentStatus.cancelled &&
      existingPayment.status !== PaymentStatus.refunded
    ) {
      throw new ConflictException(
        `Paiement deja existant avec statut non supporte: ${existingPayment.status}`,
      );
    }

    return null;
  }

  async persistPaymentWithSeatHold(params: {
    holdId: string;
    paymentIntentId: string;
    clientSecret: string | null;
    passengerId: string;
    tripId: string;
    reservationId: string;
    amount: number;
    currency: string;
    seats: number;
    method: CreatePaymentIntentDto['method'];
    existingPaymentId?: string;
  }): Promise<Payment> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();

      await tx.seatHold.updateMany({
        where: {
          id: params.holdId,
          status: SeatHoldStatus.active,
          expiresAt: { lte: now },
        },
        data: { status: SeatHoldStatus.expired },
      });

      const linkedHold = await tx.seatHold.updateMany({
        where: {
          id: params.holdId,
          status: SeatHoldStatus.active,
          paymentIntentId: null,
          expiresAt: { gt: now },
        },
        data: { paymentIntentId: params.paymentIntentId },
      });

      if (linkedHold.count !== 1) {
        throw new ConflictException(
          'Le hold de places a expire, veuillez recommencer',
        );
      }

      if (params.existingPaymentId) {
        return tx.payment.update({
          where: { id: params.existingPaymentId },
          data: {
            paymentIntentId: params.paymentIntentId,
            clientSecret: params.clientSecret,
            payerId: params.passengerId,
            tripId: params.tripId,
            reservationId: params.reservationId,
            amount: params.amount,
            currency: params.currency,
            seats: params.seats,
            method: params.method,
            status: PaymentStatus.pending,
            failureReason: null,
            finalizedAt: null,
            stripeLastEventCreated: 0,
            stripeLastEventType: null,
          },
        });
      }

      return tx.payment.create({
        data: {
          paymentIntentId: params.paymentIntentId,
          clientSecret: params.clientSecret,
          payerId: params.passengerId,
          tripId: params.tripId,
          reservationId: params.reservationId,
          amount: params.amount,
          currency: params.currency,
          seats: params.seats,
          method: params.method,
          status: PaymentStatus.pending,
        },
      });
    });
  }

  private isPaymentInFlightStatus(status: PaymentStatus): boolean {
    return (
      status === PaymentStatus.pending ||
      status === PaymentStatus.processing ||
      status === PaymentStatus.requires_action
    );
  }
}
