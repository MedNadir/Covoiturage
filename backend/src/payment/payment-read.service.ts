import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentIntentService } from './payment-intent.service';

export type PaymentRecordDto = {
  id: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  method: string;
  paymentIntentId: string;
  reservationId: string | null;
  tripId: string;
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class PaymentReadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentIntentService: PaymentIntentService,
  ) {}

  async getById(paymentId: string, userId: string): Promise<PaymentRecordDto> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
    });
    if (!payment || payment.payerId !== userId) {
      throw new NotFoundException('Paiement introuvable');
    }
    return this.mapPaymentRecord(payment);
  }

  async getMine(userId: string): Promise<PaymentRecordDto[]> {
    const payments = await this.prisma.payment.findMany({
      where: { payerId: userId },
      orderBy: { createdAt: 'desc' },
    });
    return payments.map((payment) => this.mapPaymentRecord(payment));
  }

  async getForReservation(
    passengerId: string,
    reservationId: string,
  ): Promise<{
    paymentId: string;
    paymentIntentId: string;
    status: PaymentStatus;
    clientSecret: string | null;
  } | null> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      select: { passengerId: true },
    });

    if (!reservation) {
      throw new NotFoundException('Réservation introuvable');
    }

    if (reservation.passengerId !== passengerId) {
      throw new ForbiddenException('Accès interdit à cette réservation');
    }

    const payment = await this.prisma.payment.findFirst({
      where: { reservationId },
      select: {
        id: true,
        paymentIntentId: true,
        status: true,
        clientSecret: true,
      },
    });

    if (!payment) {
      return null;
    }

    let effectiveStatus = payment.status;
    let effectiveClientSecret = payment.clientSecret;
    const SYNCABLE_STATUSES: PaymentStatus[] = [
      PaymentStatus.pending,
      PaymentStatus.requires_action,
      PaymentStatus.processing,
    ];

    if (
      this.paymentIntentService.isStripeConfigured() &&
      SYNCABLE_STATUSES.includes(payment.status)
    ) {
      const intent = await this.paymentIntentService.retrievePaymentIntentWithRetry(
        payment.paymentIntentId,
        { paymentId: payment.id, reservationId },
      );

      await this.paymentIntentService.syncPaymentWithStripeSnapshot(
        payment.id,
        payment.paymentIntentId,
        intent,
      );

      const synced = await this.prisma.payment.findUnique({
        where: { id: payment.id },
        select: {
          status: true,
          clientSecret: true,
        },
      });

      if (synced) {
        effectiveStatus = synced.status;
        effectiveClientSecret = synced.clientSecret;
      } else if (
        payment.status === PaymentStatus.requires_action &&
        !effectiveClientSecret
      ) {
        effectiveClientSecret = intent.client_secret ?? null;
        if (effectiveClientSecret) {
          await this.prisma.payment.updateMany({
            where: {
              id: payment.id,
              status: PaymentStatus.requires_action,
              clientSecret: null,
            },
            data: { clientSecret: effectiveClientSecret },
          });
        }
      }

      if (
        effectiveStatus === PaymentStatus.requires_action &&
        !effectiveClientSecret
      ) {
        throw new NotFoundException(
          'Client secret indisponible pour ce paiement en attente d action',
        );
      }
    }

    const ACTIONABLE_STATUSES: PaymentStatus[] = [
      PaymentStatus.pending,
      PaymentStatus.requires_action,
    ];

    return {
      paymentId: payment.id,
      paymentIntentId: payment.paymentIntentId,
      status: effectiveStatus,
      clientSecret: ACTIONABLE_STATUSES.includes(effectiveStatus)
        ? effectiveClientSecret
        : null,
    };
  }

  mapPaymentRecord(payment: {
    id: string;
    status: PaymentStatus;
    amount: number;
    currency: string;
    method: string;
    paymentIntentId: string;
    reservationId: string | null;
    tripId: string;
    createdAt: Date;
    updatedAt: Date;
  }): PaymentRecordDto {
    return {
      id: payment.id,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      method: payment.method,
      paymentIntentId: payment.paymentIntentId,
      reservationId: payment.reservationId,
      tripId: payment.tripId,
      createdAt: payment.createdAt.toISOString(),
      updatedAt: payment.updatedAt.toISOString(),
    };
  }
}
