import { Injectable } from '@nestjs/common';
import { PaymentStatus, ReservationStatus } from '@prisma/client';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentStripeClientService } from './payment-stripe-client.service';

@Injectable()
export class PaymentRefundService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stripeClient: PaymentStripeClientService,
    private readonly logger: AppLoggerService,
  ) {}

  async refundSucceededPayment(params: {
    paymentId: string;
    reason: string;
  }): Promise<{ refunded: boolean; reservationStatus: ReservationStatus | null }> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: params.paymentId },
      select: {
        id: true,
        paymentIntentId: true,
        status: true,
        refundId: true,
        tripId: true,
        reservationId: true,
        reservation: { select: { status: true } },
      },
    });

    if (!payment) {
      return { refunded: false, reservationStatus: null };
    }

    const reservationStatus = payment.reservation?.status ?? null;
    if (payment.status === PaymentStatus.refunded || payment.refundId) {
      return { refunded: false, reservationStatus };
    }
    if (payment.status !== PaymentStatus.succeeded || !payment.paymentIntentId) {
      return { refunded: false, reservationStatus };
    }

    const locked = await this.prisma.payment.updateMany({
      where: {
        id: payment.id,
        status: PaymentStatus.succeeded,
        refundId: null,
      },
      data: {
        status: PaymentStatus.refunding,
        refundReason: params.reason,
      },
    });

    if (locked.count !== 1) {
      return { refunded: false, reservationStatus };
    }

    try {
      const refund = await this.stripeClient.createRefund(
        {
          payment_intent: payment.paymentIntentId,
          metadata: {
            paymentId: payment.id,
            reservationId: payment.reservationId ?? '',
            reason: params.reason,
          },
        },
        { paymentId: payment.id, paymentIntentId: payment.paymentIntentId },
        { idempotencyKey: `refund:${payment.id}` },
      );

      await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.refunded,
          refundId: refund.id,
          refundedAt: new Date(),
          refundReason: params.reason,
        },
      });

      this.logger.logHttp({
        event: 'payment_refund_created',
        action: 'auto_refund',
        reason: params.reason,
        paymentId: payment.id,
        paymentIntentId: payment.paymentIntentId,
        reservationId: payment.reservationId,
        reservationStatus,
        tripId: payment.tripId,
      });

      return { refunded: true, reservationStatus };
    } catch (error) {
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.refunding },
        data: { status: PaymentStatus.succeeded },
      });
      throw error;
    }
  }
}
