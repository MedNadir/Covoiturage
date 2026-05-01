import { Injectable } from '@nestjs/common';
import { PaymentStatus, ReservationStatus, SeatHoldStatus } from '@prisma/client';
import { Cron } from '@nestjs/schedule';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACCEPTED_PAYMENT_PENDING_STATUS,
  ACCEPTED_PENDING_STATUSES,
  IN_FLIGHT_PAYMENT_STATUSES,
} from './reservation.types';
import { ReservationPaymentBridgeService } from './reservation-payment-bridge.service';

const DEPARTURE_EXPIRATION_GRACE_MS = 60_000;
const CANCEL_FAILURE_RETRY_GRACE_MS = 60_000;

/**
 * ReservationExpirationService
 *
 * Rôle :
 *   Service planifié (Cron toutes les minutes) qui purge :
 *   - les réservations ACCEPTED_PAYMENT_PENDING dont la fenêtre paiement
 *     est dépassée (passe en EXPIRED) ;
 *   - les réservations dont le départ est passé (avec une marge `GRACE_MS`).
 *
 * Pourquoi un job d'expiration :
 *   - Libère les places réservées par des passagers qui ne paient pas.
 *   - Empêche un trip "bloqué" par des holds fantômes.
 *   - Synchronise l'état avec Stripe (annulation des PaymentIntent en vol).
 *
 * Désactivation : NODE_ENV=test ou DISABLE_SCHEDULES=true (utile pour les
 *   tests unitaires/e2e qui contrôlent le temps).
 */
@Injectable()
export class ReservationExpirationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentBridge: ReservationPaymentBridgeService,
    private readonly logger: AppLoggerService,
  ) {}

  @Cron('*/1 * * * *')
  async runReservationExpirationSweep(): Promise<void> {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.DISABLE_SCHEDULES === 'true'
    ) {
      return;
    }

    try {
      await this.expireAcceptedReservations();
    } catch (error) {
      this.logger.error(
        `reservation_expiration_sweep_failed:${(error as Error).message}`,
      );
    }
  }

  async expireAcceptedReservations(
    now = new Date(),
  ): Promise<{ count: number; reservationIds: string[] }> {
    const expired = await this.prisma.$transaction(async (tx) => {
      const candidateReservations = await tx.reservation.findMany({
        where: {
          status: { in: ACCEPTED_PENDING_STATUSES },
        },
        select: {
          id: true,
          status: true,
          tripId: true,
          seatsReserved: true,
          expiresAt: true,
          trip: {
            select: {
              departureTime: true,
              totalSeats: true,
              availableSeats: true,
              bookedSeats: true,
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
        take: 200,
      });

      if (candidateReservations.length === 0) {
        return {
          count: 0,
          reservationIds: [] as string[],
          pendingPaymentsToCancel: [] as Array<{
            id: string;
            paymentIntentId: string;
            reservationId: string;
          }>,
        };
      }

      const consumedSeatsByTrip = new Map<string, number>();
      const tripIds = Array.from(
        new Set(
          candidateReservations
            .map((reservation) => reservation.tripId)
            .filter(
              (tripId): tripId is string =>
                typeof tripId === 'string' && tripId.length > 0,
            ),
        ),
      );
      if (tripIds.length > 0) {
        const consumedSeatReservations = await tx.reservation.findMany({
          where: {
            tripId: { in: tripIds },
            OR: [
              { status: ReservationStatus.CONFIRMED },
              {
                status: { in: ACCEPTED_PENDING_STATUSES },
                OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
              },
            ],
          },
          select: { tripId: true, seatsReserved: true },
        });
        for (const row of consumedSeatReservations) {
          consumedSeatsByTrip.set(
            row.tripId,
            (consumedSeatsByTrip.get(row.tripId) ?? 0) + row.seatsReserved,
          );
        }
      }

      const reservationIdsToExpire: string[] = [];
      const pendingPaymentsToCancel: Array<{
        id: string;
        paymentIntentId: string;
        reservationId: string;
      }> = [];

      for (const reservation of candidateReservations) {
        const isPaymentWindowExpired =
          typeof reservation.expiresAt === 'undefined'
            ? true
            : Boolean(
                reservation.expiresAt &&
                  reservation.expiresAt.getTime() <= now.getTime(),
              );
        const departureTime = reservation.trip?.departureTime;
        const isTripDeparted = Boolean(
          departureTime &&
            departureTime.getTime() + DEPARTURE_EXPIRATION_GRACE_MS <
              now.getTime(),
        );

        let isCapacityInsufficient = false;
        if (
          reservation.trip &&
          typeof reservation.tripId === 'string' &&
          typeof reservation.seatsReserved === 'number' &&
          reservation.seatsReserved > 0
        ) {
          const tripCapacityRaw =
            typeof reservation.trip.totalSeats === 'number' &&
            reservation.trip.totalSeats > 0
              ? reservation.trip.totalSeats
              : reservation.trip.availableSeats + reservation.trip.bookedSeats;

          if (Number.isFinite(tripCapacityRaw) && tripCapacityRaw > 0) {
            const consumedSeats = consumedSeatsByTrip.get(reservation.tripId) ?? 0;
            const consumedWithoutCurrentReservation = Math.max(
              0,
              consumedSeats - reservation.seatsReserved,
            );
            const seatsStillAvailableForReservation = Math.max(
              0,
              tripCapacityRaw - consumedWithoutCurrentReservation,
            );
            isCapacityInsufficient =
              seatsStillAvailableForReservation < reservation.seatsReserved;
          }
        }

        if (
          !isPaymentWindowExpired &&
          !isTripDeparted &&
          !isCapacityInsufficient
        ) {
          continue;
        }

        const payment = reservation.payment;
        let currentPaymentStatus = payment?.status;
        if (payment?.id) {
          const fresh = await tx.payment.findUnique({
            where: { id: payment.id },
            select: { status: true },
          });
          if (fresh?.status) {
            currentPaymentStatus = fresh.status;
          }
        }
        if (currentPaymentStatus === PaymentStatus.succeeded) {
          this.logger.logHttp({
            event: 'reservation_expiration_skipped_paid',
            action: 'skip_expire',
            reason: 'payment_already_succeeded',
            paymentId: payment?.id,
            paymentIntentId: payment?.paymentIntentId,
            reservationId: reservation.id,
            reservationStatus: reservation.status,
            tripId: reservation.tripId,
          });
          continue;
        }

        reservationIdsToExpire.push(reservation.id);

        if (
          payment &&
          IN_FLIGHT_PAYMENT_STATUSES.includes(payment.status) &&
          payment.paymentIntentId
        ) {
          pendingPaymentsToCancel.push({
            id: payment.id,
            paymentIntentId: payment.paymentIntentId,
            reservationId: reservation.id,
          });
        }
      }

      if (reservationIdsToExpire.length === 0) {
        return {
          count: 0,
          reservationIds: [] as string[],
          pendingPaymentsToCancel: [] as Array<{
            id: string;
            paymentIntentId: string;
            reservationId: string;
          }>,
        };
      }

      const updated = await tx.reservation.updateMany({
        where: {
          id: { in: reservationIdsToExpire },
          status: { in: ACCEPTED_PENDING_STATUSES },
          NOT: {
            payment: { is: { status: PaymentStatus.succeeded } },
          },
        },
        data: {
          status: ReservationStatus.EXPIRED,
          expiresAt: null,
        },
      });

      return {
        count: updated.count,
        reservationIds: reservationIdsToExpire,
        pendingPaymentsToCancel,
      };
    });

    for (const payment of expired.pendingPaymentsToCancel) {
      const cancelSucceeded = await this.paymentBridge.cancelStripePaymentIntent(
        payment.paymentIntentId,
      );

      if (cancelSucceeded) {
        if (
          typeof (this.prisma as { seatHold?: { updateMany?: unknown } }).seatHold
            ?.updateMany === 'function'
        ) {
          await this.prisma.seatHold.updateMany({
            where: {
              paymentIntentId: payment.paymentIntentId,
              status: SeatHoldStatus.active,
            },
            data: { status: SeatHoldStatus.cancelled },
          });
        }

        await this.prisma.payment.updateMany({
          where: {
            id: payment.id,
            status: { in: IN_FLIGHT_PAYMENT_STATUSES },
          },
          data: { status: PaymentStatus.cancelled },
        });

        this.logger.logHttp({
          event: 'reservation_expiration_payment_cancelled',
          action: 'expire_and_cancel',
          reason: 'payment_window_expired',
          paymentId: payment.id,
          paymentIntentId: payment.paymentIntentId,
          reservationId: payment.reservationId,
          reservationStatus: ReservationStatus.EXPIRED,
        });
      } else {
        await this.prisma.reservation.updateMany({
          where: {
            id: payment.reservationId,
            status: ReservationStatus.EXPIRED,
          },
          data: {
            status: ACCEPTED_PAYMENT_PENDING_STATUS,
            expiresAt: new Date(Date.now() + CANCEL_FAILURE_RETRY_GRACE_MS),
          },
        });

        this.logger.warn(
          `reservation_expiration_reverted_after_cancel_failure:${payment.id}:${payment.paymentIntentId}:${payment.reservationId}`,
        );
        this.logger.logHttp({
          event: 'reservation_expiration_reverted',
          action: 'revert_to_accepted_payment_pending',
          reason: 'stripe_cancel_failed_or_non_cancellable',
          paymentId: payment.id,
          paymentIntentId: payment.paymentIntentId,
          reservationId: payment.reservationId,
          reservationStatus: ACCEPTED_PAYMENT_PENDING_STATUS,
        });
      }
    }

    if (expired.count > 0) {
      this.logger.log(
        `Reservation expiration sweep: ${expired.count} reservation(s) expiree(s)`,
      );
    }

    return {
      count: expired.count,
      reservationIds: expired.reservationIds,
    };
  }
}
