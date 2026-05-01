import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentStatus, Reservation, ReservationStatus } from '@prisma/client';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import { TripService } from '../trip/trip.service';
import { ACCEPTED_PENDING_STATUSES, IN_FLIGHT_PAYMENT_STATUSES } from './reservation.types';
import { ReservationPaymentBridgeService } from './reservation-payment-bridge.service';
import { ReservationValidationService } from './reservation-validation.service';

/**
 * ReservationCancelService
 *
 * Rôle :
 *   Permet à un passager d'annuler sa propre réservation et déclenche les
 *   effets de bord transactionnels (annulation Stripe, libération de la
 *   place, notifications).
 *
 * Points d'attention :
 *   - Paiement : si un PaymentIntent est `pending|processing|requires_action`,
 *     on demande à Stripe de l'annuler via ReservationPaymentBridgeService
 *     (best-effort, l'erreur Stripe ne bloque pas l'annulation).
 *   - Concurrence : la transaction utilise Prisma pour relire l'état avant
 *     update, ce qui empêche les annulations multiples concurrentes.
 *   - Inventaire : si la réservation était CONFIRMED, le siège est libéré
 *     via TripService (sync inventaire).
 */
@Injectable()
export class ReservationCancelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tripService: TripService,
    private readonly validation: ReservationValidationService,
    private readonly paymentBridge: ReservationPaymentBridgeService,
    private readonly logger: AppLoggerService,
  ) {}

  async cancelReservation(
    reservationId: string,
    userId: string,
  ): Promise<Reservation> {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
        include: {
          trip: {
            select: {
              id: true,
              totalSeats: true,
              bookedSeats: true,
              availableSeats: true,
            },
          },
          payment: {
            select: {
              id: true,
              status: true,
              paymentIntentId: true,
            },
          },
        },
      });

      if (!reservation) {
        throw new NotFoundException('Reservation introuvable');
      }

      this.validation.assertPassengerOwnsReservation(reservation.passengerId, userId);
      this.validation.assertNotAlreadyCancelled(reservation.status);

      const paymentToCancel =
        reservation.payment?.paymentIntentId &&
        IN_FLIGHT_PAYMENT_STATUSES.includes(reservation.payment.status)
          ? {
              id: reservation.payment.id,
              paymentIntentId: reservation.payment.paymentIntentId,
            }
          : null;

      const updated = await tx.reservation.update({
        where: { id: reservationId },
        data: {
          status: ReservationStatus.CANCELLED,
          expiresAt: null,
        },
      });

      if (
        ACCEPTED_PENDING_STATUSES.includes(reservation.status) ||
        reservation.status === ReservationStatus.CONFIRMED
      ) {
        await this.tripService.updateSeatsAfterReservation(reservation.trip.id, tx);
      }

      return {
        reservation: updated,
        paymentToCancel,
      };
    });

    if (cancelled.paymentToCancel) {
      const cancelSucceeded = await this.paymentBridge.cancelStripePaymentIntent(
        cancelled.paymentToCancel.paymentIntentId,
      );
      if (cancelSucceeded) {
        await this.prisma.payment.update({
          where: { id: cancelled.paymentToCancel.id },
          data: { status: PaymentStatus.cancelled },
        });
      } else {
        this.logger.warn(
          `payment_cancel_status_not_updated_after_stripe_failure:${cancelled.paymentToCancel.id}`,
        );
      }
    }

    return cancelled.reservation;
  }
}
