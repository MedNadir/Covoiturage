import { ConflictException, Injectable } from '@nestjs/common';
import { Reservation, ReservationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RESERVATION_TX_MAX_RETRY } from './reservation.types';
import { ReservationSeatService } from './reservation-seat.service';
import { ReservationValidationService } from './reservation-validation.service';

/**
 * ReservationCreateTransactionService
 *
 * Rôle :
 *   Crée une réservation PENDING dans une transaction protégée contre
 *   les courses concurrentes. C'est le seul endroit qui INSÈRE une
 *   réservation depuis zéro (les autres paths font UPDATE).
 *
 * Stratégie de concurrence :
 *   1. `lockTripTx` (pg_advisory_xact_lock) sérialise tous les paths
 *      qui modifient l'inventaire d'un trip donné.
 *   2. Isolation Serializable + retry borné sur P2034 (sérialisation PG).
 *   3. La capacité est calculée via `getRemainingSeatsTx` qui agrège
 *      les réservations consommatrices et les holds actifs.
 *
 * Invariants vérifiés :
 *   - Trip existant et réservable (status ACTIVE/COMPLETED).
 *   - Le passager n'est pas le conducteur.
 *   - Pas de doublon (passengerId, tripId).
 *   - seats demandés ≤ remainingSeats.
 */
@Injectable()
export class ReservationCreateTransactionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly seatService: ReservationSeatService,
    private readonly validation: ReservationValidationService,
  ) {}

  async createReservationInternal(
    passengerId: string,
    tripId: string,
    seats: number,
  ): Promise<Reservation> {
    for (let attempt = 1; attempt <= RESERVATION_TX_MAX_RETRY; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            await this.seatService.lockTripTx(tx, tripId);

            const trip = await tx.trip.findUnique({
              where: { id: tripId },
              select: {
                id: true,
                status: true,
                driverId: true,
                availableSeats: true,
                totalSeats: true,
                bookedSeats: true,
              },
            });

            this.validation.assertTripExists(trip);
            this.validation.assertTripIsReservable(trip.status);
            this.validation.assertPassengerIsNotDriver(passengerId, trip.driverId);

            const existingReservation = await tx.reservation.findUnique({
              where: {
                passengerId_tripId: {
                  passengerId,
                  tripId,
                },
              },
              select: { id: true, status: true },
            });

            this.validation.assertNotDuplicateReservation(existingReservation?.id ?? null);

            const remaining = await this.seatService.getRemainingSeatsTx(tx, tripId, trip);
            this.validation.assertRemainingSeatsAvailable(remaining);
            this.validation.assertRequestedSeatsWithinRemaining(seats, remaining);

            return tx.reservation.create({
              data: {
                passengerId,
                tripId,
                seatsReserved: seats,
                status: ReservationStatus.PENDING,
              },
            });
          },
          { isolationLevel: 'Serializable' },
        );
      } catch (err: unknown) {
        const shouldRetry =
          this.isPrismaError(err, 'P2034') &&
          attempt < RESERVATION_TX_MAX_RETRY;

        if (shouldRetry) {
          continue;
        }

        if (this.isPrismaError(err, 'P2002')) {
          throw new ConflictException(
            'Vous avez deja une demande de reservation pour ce trajet',
          );
        }

        if (this.isPrismaError(err, 'P2034')) {
          throw new ConflictException('Conflit concurrent, veuillez reessayer');
        }

        throw err;
      }
    }

    throw new ConflictException(
      'Impossible de completer la reservation, veuillez reessayer',
    );
  }

  private isPrismaError(err: unknown, code: string): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: string }).code === code
    );
  }
}
