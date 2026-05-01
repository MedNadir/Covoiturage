import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  ReservationStatus,
  SeatHoldStatus,
} from '@prisma/client';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';

export const TRIP_SEAT_LOCK_NAMESPACE = 741_203;
const ACCEPTED_PAYMENT_PENDING_STATUS =
  'ACCEPTED_PAYMENT_PENDING' as ReservationStatus;

// Statuts qui consomment une place côté domaine. ReservationStatus.ACCEPTED
// n'est plus considéré actif: aucun code ne l'écrit et la migration D3
// (20260411000000_migrate_legacy_accepted_reservations) a converti toutes
// les lignes historiques en ACCEPTED_PAYMENT_PENDING. Il reste dans l'enum
// Prisma uniquement pour la réponse API legacy (cf. mapReservationStatusForApi).
const SEAT_CONSUMING_STATUSES: ReservationStatus[] = [
  ACCEPTED_PAYMENT_PENDING_STATUS,
  ReservationStatus.CONFIRMED,
];

export type TripCapacitySnapshot = {
  totalSeats: number | null;
  availableSeats: number;
  bookedSeats: number;
};

export type CapacityReport = {
  totalCapacity: number;
  confirmedSeats: number;
  activeHeldSeats: number;
  remainingSeats: number;
};

/**
 * SeatCapacityService
 *
 * Responsabilités:
 *  - Poser le verrou applicatif (pg_advisory_xact_lock) par trip à l'intérieur d'une tx.
 *  - Calculer le nombre de places restantes: totalSeats - confirmedSeats - activeHolds.
 *  - Appliquer l'invariant: confirmedSeats + activeHolds <= totalSeats.
 *
 * Ne crée/modifie AUCUN SeatHold — simple service de lecture + verrouillage.
 */
@Injectable()
export class SeatCapacityService {
  private legacyCapacityFallbackLogged = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLoggerService,
  ) {}

  /**
   * Verrou transactionnel par trip (advisory xact lock PostgreSQL).
   * Doit être appelé EN PREMIER dans toute tx qui manipule SeatHold / Reservation / Trip.bookedSeats.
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

  /**
   * Calcule la capacité dans la tx courante. Considère comme consommées:
   *  - Les réservations ACCEPTED_PAYMENT_PENDING / CONFIRMED
   *  - Les SeatHolds actifs non expirés
   *
   * Si `excludeHoldId` est fourni, ce hold est exclu du calcul (utilisé quand
   * on évalue la capacité en EXCLUANT le hold qu'on est en train de convertir).
   */
  async computeCapacityTx(
    tx: Prisma.TransactionClient,
    tripId: string,
    now: Date = new Date(),
    opts?: { excludeHoldId?: string; tripSnapshot?: TripCapacitySnapshot },
  ): Promise<CapacityReport> {
    const trip =
      opts?.tripSnapshot ??
      (await tx.trip.findUnique({
        where: { id: tripId },
        select: { totalSeats: true, availableSeats: true, bookedSeats: true },
      }));

    if (!trip) {
      throw new NotFoundException('Trajet introuvable');
    }

    const totalCapacity =
      typeof trip.totalSeats === 'number'
        ? trip.totalSeats
        : this.resolveLegacyCapacity(tripId, trip.availableSeats, trip.bookedSeats);

    const confirmedAgg = await tx.reservation.aggregate({
      where: {
        tripId,
        status: { in: SEAT_CONSUMING_STATUSES },
      },
      _sum: { seatsReserved: true },
    });
    const confirmedSeats = confirmedAgg._sum.seatsReserved ?? 0;

    const holdFilter: Prisma.SeatHoldWhereInput = {
      tripId,
      status: SeatHoldStatus.active,
      expiresAt: { gt: now },
    };
    if (opts?.excludeHoldId) {
      holdFilter.id = { not: opts.excludeHoldId };
    }
    const holdAgg = await tx.seatHold.aggregate({
      where: holdFilter,
      _sum: { seats: true },
    });
    const activeHeldSeats = holdAgg._sum.seats ?? 0;

    const remainingSeats = Math.max(
      0,
      totalCapacity - confirmedSeats - activeHeldSeats,
    );

    return { totalCapacity, confirmedSeats, activeHeldSeats, remainingSeats };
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
        SeatCapacityService.name,
      );
    }
    return capacity;
  }

  /**
   * Vérifie l'invariant: confirmedSeats + activeHolds <= totalCapacity.
   * Lève une ConflictException si violation.
   */
  assertInvariantOrThrow(report: CapacityReport): void {
    if (report.confirmedSeats + report.activeHeldSeats > report.totalCapacity) {
      throw new ConflictException(
        'Invariant capacity violated: confirmed seats plus active holds exceed trip capacity',
      );
    }
  }

  /**
   * Vérifie que `requestedSeats` peuvent être reservées. Lève si insuffisant.
   */
  assertSeatsAvailable(report: CapacityReport, requestedSeats: number): void {
    if (requestedSeats > report.remainingSeats) {
      throw new ConflictException('Nombre de places insuffisant');
    }
  }
}
