import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  ReservationStatus,
  SeatHoldStatus,
  TripStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppErrorCode } from '../common/errors/app-error-codes';
import { AppException } from '../common/errors/app-exception';
import { SeatCapacityService } from './services/seat-capacity.service';

const SEAT_HOLD_TTL_MS = 10 * 60 * 1000;
const SEAT_HOLD_TX_MAX_RETRY = 3;

/**
 * SeatHoldService
 *
 * Responsabilités (cycle de vie d'un hold):
 *   - create : crée un hold actif pour un payer
 *   - expire : passe les holds actifs dont expiresAt <= now à SeatHoldStatus.expired
 *   - convert: passe un hold ACTIF -> converted (uniquement quand le paiement succeeded)
 *   - cancel : passe un hold actif -> cancelled
 *
 * La capacité (invariant + calcul du remaining) est déléguée à SeatCapacityService.
 * Les anciennes méthodes publiques (createSeatHoldForIntent, cancelSeatHoldForPaymentIntent,
 * releaseSeatHoldAfterIntentFailure, getRemainingSeatsWithActiveHoldsTx, lockTripSeatInventoryTx)
 * sont préservées pour compatibilité avec les callers existants.
 */
@Injectable()
export class SeatHoldService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly capacity: SeatCapacityService,
  ) {}

  // ─── API publique conservée (wrappers) ──────────────────────────────────

  async lockTripSeatInventoryTx(
    tx: Prisma.TransactionClient,
    tripId: string,
  ): Promise<void> {
    return this.capacity.lockTripTx(tx, tripId);
  }

  async getRemainingSeatsWithActiveHoldsTx(
    tx: Prisma.TransactionClient,
    tripId: string,
    now: Date,
    tripSnapshot?: {
      availableSeats: number;
      totalSeats: number | null;
      bookedSeats: number;
    },
    excludeHoldId?: string,
  ): Promise<number> {
    const report = await this.capacity.computeCapacityTx(tx, tripId, now, {
      excludeHoldId,
      tripSnapshot,
    });
    return report.remainingSeats;
  }

  async createSeatHoldForIntent(
    passengerId: string,
    tripId: string,
    seats: number,
    options?: { alreadyReservedSeats?: number },
  ): Promise<{ tripId: string; amount: number; holdId: string }> {
    if (!Number.isInteger(seats) || seats < 1) {
      throw new BadRequestException(
        'Le nombre de places doit etre un entier superieur ou egal a 1',
      );
    }

    for (let attempt = 1; attempt <= SEAT_HOLD_TX_MAX_RETRY; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const now = new Date();
            await this.capacity.lockTripTx(tx, tripId);

            await this.expireStaleHoldsTx(tx, tripId, now);

            const trip = await tx.trip.findUnique({
              where: { id: tripId },
              select: {
                id: true,
                status: true,
                driverId: true,
                price: true,
                departureTime: true,
                availableSeats: true,
                totalSeats: true,
                bookedSeats: true,
              },
            });

            if (!trip) throw new NotFoundException('Trajet introuvable');

            if (
              trip.status !== TripStatus.ACTIVE &&
              trip.status !== TripStatus.COMPLETED
            ) {
              throw new ConflictException("Ce trajet n'est plus reservable");
            }

            if (trip.departureTime.getTime() <= now.getTime()) {
              throw new AppException(
                AppErrorCode.TRIP_EXPIRED,
                'Le depart du trajet est depasse',
                HttpStatus.CONFLICT,
              );
            }

            if (trip.driverId === passengerId) {
              throw new ForbiddenException(
                'Le conducteur ne peut pas payer son propre trajet',
              );
            }

            const unitAmount = Math.round((trip.price ?? 0) * 100);

            const existingActiveHold = await tx.seatHold.findFirst({
              where: {
                tripId,
                userId: passengerId,
                status: SeatHoldStatus.active,
                expiresAt: { gt: now },
              },
              select: { id: true, seats: true },
            });

            if (existingActiveHold) {
              return {
                tripId,
                amount: unitAmount * existingActiveHold.seats,
                holdId: existingActiveHold.id,
              };
            }

            const report = await this.capacity.computeCapacityTx(
              tx,
              trip.id,
              now,
              {
                tripSnapshot: {
                  totalSeats: trip.totalSeats,
                  availableSeats: trip.availableSeats,
                  bookedSeats: trip.bookedSeats,
                },
              },
            );
            const alreadyReservedSeats = Math.max(
              0,
              options?.alreadyReservedSeats ?? 0,
            );
            const additionalSeatsNeeded = Math.max(
              0,
              seats - alreadyReservedSeats,
            );

            this.capacity.assertSeatsAvailable(report, additionalSeatsNeeded);

            const hold = await tx.seatHold.create({
              data: {
                tripId: trip.id,
                userId: passengerId,
                seats,
                status: SeatHoldStatus.active,
                expiresAt: new Date(now.getTime() + SEAT_HOLD_TTL_MS),
              },
              select: { id: true },
            });

            return {
              tripId: trip.id,
              amount: unitAmount * seats,
              holdId: hold.id,
            };
          },
          { isolationLevel: 'Serializable' },
        );
      } catch (error) {
        if (this.isPrismaError(error, 'P2034')) {
          if (attempt < SEAT_HOLD_TX_MAX_RETRY) continue;
          throw new ConflictException('Conflit concurrent, veuillez reessayer');
        }
        if (this.isPrismaError(error, 'P2002')) {
          throw new ConflictException(
            'Vous avez deja un hold actif pour ce trajet',
          );
        }
        throw error;
      }
    }

    throw new ConflictException(
      'Impossible de reserver les places pour ce paiement',
    );
  }

  async cancelSeatHoldForPaymentIntent(
    paymentIntentId: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.seatHold.updateMany({
        where: {
          paymentIntentId,
          status: SeatHoldStatus.active,
          expiresAt: { lte: now },
        },
        data: { status: SeatHoldStatus.expired },
      });

      await tx.seatHold.updateMany({
        where: { paymentIntentId, status: SeatHoldStatus.active },
        data: { status: SeatHoldStatus.cancelled },
      });
    });
  }

  async releaseSeatHoldAfterIntentFailure(holdId: string): Promise<void> {
    await this.prisma.seatHold.updateMany({
      where: { id: holdId, status: SeatHoldStatus.active },
      data: { status: SeatHoldStatus.cancelled },
    });
  }

  // ─── Nouvelles API focalisées (cycle de vie explicite) ──────────────────

  /**
   * Passe tous les holds expirés (expiresAt <= now) du trip à SeatHoldStatus.expired.
   * Doit être appelé dans une tx ayant déjà pris le verrou trip.
   */
  async expireStaleHoldsTx(
    tx: Prisma.TransactionClient,
    tripId: string,
    now: Date,
  ): Promise<number> {
    const result = await tx.seatHold.updateMany({
      where: {
        tripId,
        status: SeatHoldStatus.active,
        expiresAt: { lte: now },
      },
      data: { status: SeatHoldStatus.expired },
    });
    return result.count;
  }

  /**
   * Convertit un hold actif lié au paymentIntent en SeatHoldStatus.converted.
   * ⚠️ Doit être appelé UNIQUEMENT après validation stricte du paiement succeeded.
   * Idempotent: retourne silencieusement si le hold est déjà converted.
   * Doit être appelé dans une tx avec verrou trip posé.
   */
  async convertHoldForPaymentIntentTx(
    tx: Prisma.TransactionClient,
    paymentIntentId: string,
    now: Date = new Date(),
  ): Promise<void> {
    const converted = await tx.seatHold.updateMany({
      where: {
        paymentIntentId,
        status: SeatHoldStatus.active,
        expiresAt: { gt: now },
      },
      data: { status: SeatHoldStatus.converted },
    });

    if (converted.count > 0) return;

    // Hold introuvable ou statut non actif: doit être déjà converted pour rester idempotent.
    const existing = await tx.seatHold.findUnique({
      where: { paymentIntentId },
      select: { status: true },
    });

    if (!existing) {
      throw new ConflictException(
        `Hold introuvable pour le paymentIntent: ${paymentIntentId}`,
      );
    }

    if (existing.status !== SeatHoldStatus.converted) {
      throw new ConflictException(
        `Hold non actif pour le paymentIntent: ${paymentIntentId} (status=${existing.status})`,
      );
    }
  }

  /**
   * Vérifie qu'aucun hold actif ne persiste pour ce paymentIntent après conversion.
   */
  async assertNoLingeringActiveHoldsTx(
    tx: Prisma.TransactionClient,
    paymentIntentId: string,
  ): Promise<void> {
    const remainingActive = await tx.seatHold.count({
      where: { paymentIntentId, status: SeatHoldStatus.active },
    });

    if (remainingActive > 0) {
      throw new ConflictException(
        `Hold actif persistant apres confirmation: ${paymentIntentId}`,
      );
    }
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
