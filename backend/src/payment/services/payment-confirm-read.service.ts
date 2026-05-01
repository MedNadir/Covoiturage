import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentStatus, ReservationStatus } from '@prisma/client';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentIntentService } from '../payment-intent.service';
import { PaymentReadService, type PaymentRecordDto } from '../payment-read.service';

@Injectable()
export class PaymentConfirmReadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLoggerService,
    private readonly paymentIntentService: PaymentIntentService,
    private readonly paymentReadService: PaymentReadService,
  ) {}

  async confirmPayment(
    paymentId: string,
    userId: string,
  ): Promise<{
    payment: PaymentRecordDto;
    reservation: { id: string; status: ReservationStatus } | null;
  }> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        payerId: true,
        status: true,
        paymentIntentId: true,
        reservationId: true,
        reservation: { select: { id: true, status: true } },
      },
    });

    if (!payment) {
      throw new NotFoundException('Paiement introuvable');
    }
    if (payment.payerId !== userId) {
      throw new ForbiddenException('Accès interdit à ce paiement');
    }

    if (payment.status === PaymentStatus.succeeded) {
      return this.buildConfirmResponse(payment.id);
    }

    if (payment.status === PaymentStatus.processing) {
      throw new BadRequestException(
        'Paiement en cours de traitement Stripe, veuillez patienter',
      );
    }

    if (payment.status === PaymentStatus.requires_action) {
      throw new BadRequestException(
        'Action 3D Secure requise — finalisez la confirmation Stripe côté client',
      );
    }

    if (
      payment.status === PaymentStatus.failed ||
      payment.status === PaymentStatus.cancelled ||
      payment.status === PaymentStatus.refunded
    ) {
      throw new BadRequestException(
        `Paiement dans un état terminal non récupérable (${payment.status})`,
      );
    }

    const paymentIntentId = payment.paymentIntentId?.trim();
    if (!paymentIntentId) {
      throw new BadRequestException('PaymentIntent manquant sur ce paiement');
    }

    const intent = await this.paymentIntentService.retrievePaymentIntentWithRetry(
      paymentIntentId,
      { paymentId: payment.id, reservationId: payment.reservationId ?? undefined },
    );

    if (intent.status === 'requires_action') {
      throw new BadRequestException(
        'Action 3D Secure requise — finalisez la confirmation Stripe côté client',
      );
    }

    if (intent.status === 'processing') {
      throw new BadRequestException(
        'Paiement en cours de traitement Stripe, veuillez patienter',
      );
    }

    if (intent.status !== 'succeeded' && intent.status !== 'requires_payment_method') {
      throw new ConflictException(
        `Paiement non confirmé côté Stripe (${intent.status})`,
      );
    }

    await this.paymentIntentService.syncPaymentWithStripeSnapshot(
      payment.id,
      paymentIntentId,
      intent,
    );

    return this.buildConfirmResponse(payment.id);
  }

  private async buildConfirmResponse(paymentId: string): Promise<{
    payment: PaymentRecordDto;
    reservation: { id: string; status: ReservationStatus } | null;
  }> {
    const refreshedPayment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        status: true,
        amount: true,
        currency: true,
        method: true,
        paymentIntentId: true,
        reservationId: true,
        tripId: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!refreshedPayment) {
      throw new NotFoundException('Paiement introuvable après confirmation');
    }

    const refreshedReservation = refreshedPayment.reservationId
      ? await this.prisma.reservation.findUnique({
          where: { id: refreshedPayment.reservationId },
          select: { id: true, status: true },
        })
      : null;

    this.logger.logHttp({
      event: 'payment_confirm_completed',
      paymentId: refreshedPayment.id,
      paymentStatus: refreshedPayment.status,
      reservationId: refreshedReservation?.id ?? null,
      reservationStatus: refreshedReservation?.status ?? null,
    });

    return {
      payment: this.paymentReadService.mapPaymentRecord(refreshedPayment),
      reservation: refreshedReservation
        ? { id: refreshedReservation.id, status: refreshedReservation.status }
        : null,
    };
  }
}
