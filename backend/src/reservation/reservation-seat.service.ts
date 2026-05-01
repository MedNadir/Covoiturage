import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ReservationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TRIP_SEAT_LOCK_NAMESPACE } from '../payment/services/seat-capacity.service';
import {
  ACCEPTED_PENDING_STATUSES,
} from './reservation.types';

@Injectable()
export class ReservationSeatService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Verrou transactionnel par trip (advisory xact lock PostgreSQL).
   * Doit etre la PREMIERE operation dans toute tx qui lit puis modifie
   * Reservation / SeatHold / Trip.bookedSeats. Utilise le meme namespace
   * que SeatCapacityService.lockTripTx pour garantir la serialisation
   * inter-services (creation reservation <-> seat hold <-> trip inventory).
   */
  async lockTripTx(
    tx: Prisma.TransactionClient,
    tripId: string,
  ): Promise<void> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        (${TRIP_SEAT_LOCK_NAMESPACE}::bigint << 32) | hashtext(${tripId})::bigint
      )
    `;
  }

  async getRemainingSeats(tripId: string): Promise<number> {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) {
      throw new NotFoundException('Trajet introuvable');
    }

    const consumed = await this.getConsumedSeatsForTrip(
      tripId,
      this.prisma,
      new Date(),
    );

    const capacity =
      typeof trip.totalSeats === 'number'
        ? trip.totalSeats
        : trip.availableSeats + trip.bookedSeats;

    return Math.max(0, capacity - consumed);
  }

  async getRemainingSeatsTx(
    tx: Prisma.TransactionClient,
    tripId: string,
    tripSnapshot?: {
      availableSeats: number;
      totalSeats: number | null;
      bookedSeats: number;
    },
  ): Promise<number> {
    const now = new Date();
    const trip =
      tripSnapshot ??
      (await tx.trip.findUnique({
        where: { id: tripId },
        select: { availableSeats: true, totalSeats: true, bookedSeats: true },
      }));

    if (!trip) {
      throw new NotFoundException('Trajet introuvable');
    }

    const consumed = await this.getConsumedSeatsForTrip(tripId, tx, now);
    const capacity =
      typeof trip.totalSeats === 'number'
        ? trip.totalSeats
        : trip.availableSeats + trip.bookedSeats;

    return Math.max(0, capacity - consumed);
  }

  async getConsumedSeatsForTrip(
    tripId: string,
    prisma: Prisma.TransactionClient | PrismaService,
    now: Date,
  ): Promise<number> {
    const agg = await prisma.reservation.aggregate({
      where: {
        tripId,
        OR: [
          { status: ReservationStatus.CONFIRMED },
          {
            status: { in: ACCEPTED_PENDING_STATUSES },
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        ],
      },
      _sum: { seatsReserved: true },
    });

    return agg?._sum?.seatsReserved ?? 0;
  }

  async normalizeAcceptedReservationStatus(
    reservationId: string,
    status: ReservationStatus,
    expiresAt: Date | null,
  ): Promise<ReservationStatus> {
    if (!ACCEPTED_PENDING_STATUSES.includes(status) || !expiresAt) {
      return status;
    }

    if (expiresAt.getTime() > Date.now()) {
      return status;
    }

    const updated = await this.prisma.reservation.updateMany({
      where: {
        id: reservationId,
        status: { in: ACCEPTED_PENDING_STATUSES },
        expiresAt: { lte: new Date() },
      },
      data: {
        status: ReservationStatus.EXPIRED,
        expiresAt: null,
      },
    });

    return updated.count === 1 ? ReservationStatus.EXPIRED : status;
  }

  async normalizeAcceptedReservationStatusTx(
    tx: Prisma.TransactionClient,
    reservationId: string,
    status: ReservationStatus,
    expiresAt: Date | null,
  ): Promise<ReservationStatus> {
    if (!ACCEPTED_PENDING_STATUSES.includes(status) || !expiresAt) {
      return status;
    }

    if (expiresAt.getTime() > Date.now()) {
      return status;
    }

    const updated = await tx.reservation.updateMany({
      where: {
        id: reservationId,
        status: { in: ACCEPTED_PENDING_STATUSES },
        expiresAt: { lte: new Date() },
      },
      data: {
        status: ReservationStatus.EXPIRED,
        expiresAt: null,
      },
    });

    return updated.count === 1 ? ReservationStatus.EXPIRED : status;
  }
}
