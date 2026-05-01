import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Reservation, ReservationStatus } from '@prisma/client';
import {
  ACCEPTED_PAYMENT_PENDING_STATUS,
  ACCEPTED_PAYMENT_TTL_MS,
  RESERVATION_TX_MAX_RETRY,
} from './reservation.types';
import { ReservationNotificationService } from './reservation-notification.service';
import { ReservationSeatService } from './reservation-seat.service';
import { ReservationValidationService } from './reservation-validation.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * ReservationTransitionService
 *
 * Rôle :
 *   Implémente les transitions d'état côté conducteur :
 *   PENDING → ACCEPTED_PAYMENT_PENDING (acceptation, ouvre la fenêtre paiement)
 *   PENDING → REJECTED (refus).
 *
 * Pourquoi acceptReservation a besoin du verrou :
 *   - L'acceptation pose la capacité métier (le siège est "réservé" pour
 *     le passager le temps qu'il paie). Deux acceptations concurrentes
 *     sur un trip presque plein pourraient dépasser totalSeats sans
 *     l'advisory lock + Serializable.
 *
 * TTL paiement :
 *   - Une fois acceptée, le passager dispose de ACCEPTED_PAYMENT_TTL_MS
 *     pour payer. Au-delà, la réservation expire et la place est libérée.
 */
@Injectable()
export class ReservationTransitionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reservationNotifications: ReservationNotificationService,
    private readonly seatService: ReservationSeatService,
    private readonly validation: ReservationValidationService,
  ) {}

  async acceptReservation(
    reservationId: string,
    driverId: string,
  ): Promise<Reservation> {
    const acceptedUntil = new Date(Date.now() + ACCEPTED_PAYMENT_TTL_MS);

    const accepted = await this.runWithSerializableRetry(() =>
      this.prisma.$transaction(
      async (tx) => {
        const reservation = await tx.reservation.findUnique({
          where: { id: reservationId },
          include: {
            trip: {
              select: {
                id: true,
                status: true,
                driverId: true,
                availableSeats: true,
                totalSeats: true,
                bookedSeats: true,
              },
            },
          },
        });

        if (!reservation) {
          throw new NotFoundException('Reservation introuvable');
        }

        await this.seatService.lockTripTx(tx, reservation.tripId);

        this.validation.assertDriverOwnsTrip(reservation.trip.driverId, driverId);
        this.validation.assertTripIsActive(reservation.trip.status);

        const normalizedStatus =
          await this.seatService.normalizeAcceptedReservationStatusTx(
            tx,
            reservation.id,
            reservation.status,
            reservation.expiresAt,
          );

        if (normalizedStatus === ACCEPTED_PAYMENT_PENDING_STATUS) {
          return {
            reservation: reservation as Reservation,
            passengerId: reservation.passengerId,
            tripId: reservation.tripId,
            notifyPassenger: false,
          };
        }

        this.validation.assertPendingReservationForAccept(normalizedStatus);

        const consumedSeats = await this.seatService.getConsumedSeatsForTrip(
          reservation.tripId,
          tx,
          new Date(),
        );

        const capacity =
          typeof reservation.trip.totalSeats === 'number'
            ? reservation.trip.totalSeats
            : reservation.trip.availableSeats + reservation.trip.bookedSeats;

        this.validation.assertCapacityForAcceptance(
          consumedSeats,
          reservation.seatsReserved,
          capacity,
        );

        const updated = await tx.reservation.update({
          where: { id: reservationId },
          data: {
            status: ACCEPTED_PAYMENT_PENDING_STATUS,
            expiresAt: acceptedUntil,
          },
        });

        return {
          reservation: updated,
          passengerId: reservation.passengerId,
          tripId: reservation.tripId,
          notifyPassenger: true,
        };
      },
      { isolationLevel: 'Serializable' },
      ),
    );

    if (accepted.notifyPassenger) {
      await this.reservationNotifications.notifyPassengerReservationAccepted(
        accepted.passengerId,
        accepted.tripId,
        accepted.reservation.id,
      );
    }

    return accepted.reservation;
  }

  async rejectReservation(
    reservationId: string,
    driverId: string,
  ): Promise<Reservation> {
    const rejected = await this.prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
        include: { trip: { select: { id: true, driverId: true } } },
      });

      if (!reservation) {
        throw new NotFoundException('Reservation introuvable');
      }

      this.validation.assertDriverOwnsTripForReject(
        reservation.trip.driverId,
        driverId,
      );

      const normalizedStatus =
        await this.seatService.normalizeAcceptedReservationStatusTx(
          tx,
          reservation.id,
          reservation.status,
          reservation.expiresAt,
        );

      if (normalizedStatus === ReservationStatus.REJECTED) {
        return {
          reservation: reservation as Reservation,
          passengerId: reservation.passengerId,
          tripId: reservation.tripId,
          notifyPassenger: false,
        };
      }

      this.validation.assertPendingReservationForReject(normalizedStatus);

      const updated = await tx.reservation.update({
        where: { id: reservationId },
        data: {
          status: ReservationStatus.REJECTED,
          expiresAt: null,
        },
      });

      return {
        reservation: updated,
        passengerId: reservation.passengerId,
        tripId: reservation.tripId,
        notifyPassenger: true,
      };
    });

    if (rejected.notifyPassenger) {
      await this.reservationNotifications.notifyPassengerReservationDeclined(
        rejected.passengerId,
        rejected.tripId,
        rejected.reservation.id,
      );
    }

    return rejected.reservation;
  }

  private async runWithSerializableRetry<T>(run: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= RESERVATION_TX_MAX_RETRY; attempt += 1) {
      try {
        return await run();
      } catch (error) {
        lastError = error;
        if (this.isPrismaError(error, 'P2034') && attempt < RESERVATION_TX_MAX_RETRY) {
          continue;
        }
        if (this.isPrismaError(error, 'P2034')) {
          throw new ConflictException('Conflit concurrent, veuillez reessayer');
        }
        throw error;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new ConflictException('Conflit concurrent, veuillez reessayer');
  }

  private isPrismaError(error: unknown, code: string): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === code
    );
  }
}
