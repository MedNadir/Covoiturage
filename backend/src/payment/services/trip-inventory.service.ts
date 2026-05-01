import { Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  ReservationStatus,
  SeatHoldStatus,
  TripStatus,
} from '@prisma/client';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import { TripUpdatedEvent } from '../events/payment.events';
import { SeatCapacityService } from './seat-capacity.service';

/**
 * TripInventoryService
 *
 * Responsabilité unique: synchroniser Trip.bookedSeats / availableSeats / status
 * de manière atomique à partir des réservations confirmées + holds actifs.
 *
 * Doit être appelé DANS une transaction qui a déjà posé le verrou trip.
 *
 * Ne publie AUCUN événement: retourne le payload si un vrai changement a eu
 * lieu, `null` sinon. L'appelant est responsable d'émettre `trip.updated`
 * APRÈS le commit de la transaction (cf. M3: éviter les events fuités sur
 * rollback).
 */
@Injectable()
export class TripInventoryService {
  private legacyCapacityFallbackLogged = false;

  constructor(
    private readonly capacity: SeatCapacityService,
    private readonly logger: AppLoggerService,
  ) {}

  async syncFromConfirmedReservationsTx(
    tx: Prisma.TransactionClient,
    tripId: string,
  ): Promise<TripUpdatedEvent | null> {
    await this.capacity.lockTripTx(tx, tripId);

    const trip = await tx.trip.findUnique({
      where: { id: tripId },
      select: {
        id: true,
        status: true,
        totalSeats: true,
        availableSeats: true,
        bookedSeats: true,
      },
    });

    if (!trip) {
      throw new NotFoundException('Trajet introuvable');
    }

    const confirmedAgg = await tx.reservation.aggregate({
      where: { tripId, status: ReservationStatus.CONFIRMED },
      _sum: { seatsReserved: true },
    });
    const activeHoldsAgg = await tx.seatHold.aggregate({
      where: {
        tripId,
        status: SeatHoldStatus.active,
        expiresAt: { gt: new Date() },
      },
      _sum: { seats: true },
    });

    const bookedSeats = confirmedAgg._sum.seatsReserved ?? 0;
    const activeHeldSeats = activeHoldsAgg._sum.seats ?? 0;
    const baseCapacity =
      typeof trip.totalSeats === 'number'
        ? trip.totalSeats
        : this.resolveLegacyCapacity(
            trip.id,
            trip.availableSeats,
            trip.bookedSeats,
          );

    this.capacity.assertInvariantOrThrow({
      totalCapacity: baseCapacity,
      confirmedSeats: bookedSeats,
      activeHeldSeats,
      remainingSeats: Math.max(0, baseCapacity - bookedSeats - activeHeldSeats),
    });

    const availableSeats = Math.max(baseCapacity - bookedSeats, 0);

    let nextStatus = trip.status;
    if (trip.status === TripStatus.ACTIVE && availableSeats === 0) {
      nextStatus = TripStatus.COMPLETED;
    }
    if (trip.status === TripStatus.COMPLETED && availableSeats > 0) {
      nextStatus = TripStatus.ACTIVE;
    }

    const hasRealChange =
      trip.bookedSeats !== bookedSeats ||
      trip.availableSeats !== availableSeats ||
      trip.status !== nextStatus;

    if (!hasRealChange) {
      return null;
    }

    await tx.trip.update({
      where: { id: trip.id },
      data: { bookedSeats, availableSeats, status: nextStatus },
    });

    this.logger.logHttp({
      event: 'trip_inventory_synced',
      tripId,
      bookedSeats,
      availableSeats,
      status: nextStatus,
    });

    return {
      tripId,
      bookedSeats,
      availableSeats,
      totalSeats: trip.totalSeats,
    };
  }

  private resolveLegacyCapacity(
    tripId: string,
    availableSeats: number,
    bookedSeats: number,
  ): number {
    const capacity = availableSeats + bookedSeats;
    if (!this.legacyCapacityFallbackLogged) {
      this.legacyCapacityFallbackLogged = true;
      this.logger.warn(
        `legacy_totalSeats_fallback_used trip=${tripId} resolvedCapacity=${capacity}`,
      );
    }
    return capacity;
  }
}
