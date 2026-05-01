import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Reservation, ReservationStatus } from '@prisma/client';
import { IdempotencyService } from '../idempotency/idempotency.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReservationCreateTransactionService } from './reservation-create-transaction.service';
import { ReservationExpirationService } from './reservation-expiration.service';
import { ReservationNotificationService } from './reservation-notification.service';
import { ReservationReadModelService } from './reservation-read-model.service';
import { ReservationSeatService } from './reservation-seat.service';
import type {
  CreateReservationOptions,
  ReservationWithPayment,
  ReservationWorkflowResponse,
  UpsertReservationResult,
} from './reservation.types';
import { ACCEPTED_PENDING_STATUSES, RESERVATION_TX_MAX_RETRY } from './reservation.types';
import { ReservationValidationService } from './reservation-validation.service';

/**
 * ReservationCreationService
 *
 * Rôle :
 *   Orchestre la création (ou la réutilisation) d'une réservation pour un
 *   couple (passenger, trip), et expose le workflow complet attendu par le
 *   frontend (création + notification conducteur/passager + DTO de retour).
 *
 * Invariants métier :
 *   - Un seul couple (passengerId, tripId) actif à la fois (clé unique
 *     côté Prisma + statut PENDING/ACCEPTED_PAYMENT_PENDING/CONFIRMED).
 *   - Une réservation REJECTED/CANCELLED/EXPIRED peut être ré-ouverte si
 *     la capacité le permet.
 *   - Les places confirmées + holds actifs ne peuvent jamais dépasser
 *     totalSeats du trajet (vérifié sous verrou par lockTripTx).
 *
 * Concurrence :
 *   - Le path REOPENED tourne en transaction Serializable + advisory lock
 *     PostgreSQL (cf. ReservationSeatService.lockTripTx) pour empêcher la
 *     sur-réservation entre deux requêtes concurrentes.
 *   - Retry borné (RESERVATION_TX_MAX_RETRY) sur erreur P2034.
 *
 * Idempotence :
 *   - Si `idempotencyKey` est fourni, l'exécution passe par
 *     IdempotencyService → rejouer le même appel renvoie le même résultat.
 */
@Injectable()
export class ReservationCreationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotencyService: IdempotencyService,
    private readonly reservationNotifications: ReservationNotificationService,
    private readonly expirationService: ReservationExpirationService,
    private readonly createTransactionService: ReservationCreateTransactionService,
    private readonly seatService: ReservationSeatService,
    private readonly readModels: ReservationReadModelService,
    private readonly validation: ReservationValidationService,
  ) {}

  async createOrReuseReservationWorkflow(
    passengerId: string,
    tripId: string,
    seats = 1,
    options?: CreateReservationOptions,
  ): Promise<ReservationWorkflowResponse> {
    await this.expirationService.expireAcceptedReservations();
    this.validation.validateSeats(seats);

    if (!options?.idempotencyKey) {
      const { reservation, action } = await this.upsertReservationForTrip(
        passengerId,
        tripId,
        seats,
      );

      if (action !== 'REUSED') {
        await this.reservationNotifications.notifyDriverReservationRequested({
          passengerId,
          tripId,
          reservationId: reservation.id,
        });
        await this.reservationNotifications.notifyPassengerReservationRequested(
          passengerId,
          tripId,
          reservation.id,
        );
      }

      return this.buildWorkflowResponse(reservation);
    }

    const execution = await this.idempotencyService.execute({
      scope: `reservation:create:${passengerId}:${tripId}`,
      key: options.idempotencyKey,
      payload: { seats },
      run: async () => {
        const { reservation, action } = await this.upsertReservationForTrip(
          passengerId,
          tripId,
          seats,
        );

        if (action !== 'REUSED') {
          await this.reservationNotifications.notifyDriverReservationRequested({
            passengerId,
            tripId,
            reservationId: reservation.id,
          });
          await this.reservationNotifications.notifyPassengerReservationRequested(
            passengerId,
            tripId,
            reservation.id,
          );
        }

        return { reservationId: reservation.id };
      },
    });

    const reservation = await this.ensureReservationWithPayment(
      execution.value.reservationId,
    );

    return this.buildWorkflowResponse(reservation);
  }

  async createReservation(
    passengerId: string,
    tripId: string,
    seats = 1,
    options?: CreateReservationOptions,
  ): Promise<Reservation> {
    this.validation.validateSeats(seats);

    if (!options?.idempotencyKey) {
      return this.createTransactionService.createReservationInternal(
        passengerId,
        tripId,
        seats,
      );
    }

    const execution = await this.idempotencyService.execute({
      scope: `reservation:create:${passengerId}:${tripId}`,
      key: options.idempotencyKey,
      payload: { seats },
      run: async () => {
        const created =
          await this.createTransactionService.createReservationInternal(
            passengerId,
            tripId,
            seats,
          );
        return { reservationId: created.id };
      },
    });

    const reservation = await this.prisma.reservation.findUnique({
      where: { id: execution.value.reservationId },
    });

    if (!reservation) {
      throw new NotFoundException('Reservation introuvable');
    }

    return reservation;
  }

  private async upsertReservationForTrip(
    passengerId: string,
    tripId: string,
    seats: number,
  ): Promise<UpsertReservationResult> {
    const existingReservation = await this.prisma.reservation.findUnique({
      where: {
        passengerId_tripId: {
          passengerId,
          tripId,
        },
      },
      include: {
        payment: {
          select: { status: true },
        },
      },
    });

    if (!existingReservation) {
      const created =
        await this.createTransactionService.createReservationInternal(
          passengerId,
          tripId,
          seats,
        );
      return {
        reservation: await this.ensureReservationWithPayment(created.id),
        action: 'CREATED',
      };
    }

    const normalizedStatus = await this.seatService.normalizeAcceptedReservationStatus(
      existingReservation.id,
      existingReservation.status,
      existingReservation.expiresAt,
    );

    if (normalizedStatus !== existingReservation.status) {
      existingReservation.status = normalizedStatus;
      if (normalizedStatus === ReservationStatus.EXPIRED) {
        existingReservation.expiresAt = null;
      }
    }

    if (
      existingReservation.status === ReservationStatus.PENDING ||
      ACCEPTED_PENDING_STATUSES.includes(existingReservation.status) ||
      existingReservation.status === ReservationStatus.CONFIRMED
    ) {
      return {
        reservation: existingReservation,
        action: 'REUSED',
      };
    }

    if (
      existingReservation.status === ReservationStatus.REJECTED ||
      existingReservation.status === ReservationStatus.CANCELLED ||
      existingReservation.status === ReservationStatus.EXPIRED
    ) {
      const reopened = await this.runWithSerializableRetry(() =>
        this.prisma.$transaction(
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

          const remaining = await this.seatService.getRemainingSeatsTx(tx, tripId, trip);
          this.validation.assertRemainingSeatsAvailable(remaining);
          this.validation.assertRequestedSeatsWithinRemaining(seats, remaining);

          return tx.reservation.update({
            where: { id: existingReservation.id },
            data: {
              seatsReserved: seats,
              status: ReservationStatus.PENDING,
              expiresAt: null,
            },
            include: {
              payment: {
                select: { status: true },
              },
            },
          });
        },
        { isolationLevel: 'Serializable' },
        ),
      );

      return {
        reservation: reopened,
        action: 'REOPENED',
      };
    }

    return {
      reservation: existingReservation,
      action: 'REUSED',
    };
  }

  private async ensureReservationWithPayment(
    reservationId: string,
  ): Promise<ReservationWithPayment> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: {
        payment: {
          select: { status: true },
        },
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reservation introuvable');
    }

    return reservation;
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

  private async buildWorkflowResponse(
    reservation: ReservationWithPayment,
  ): Promise<ReservationWorkflowResponse> {
    const remainingSeats = await this.seatService.getRemainingSeats(
      reservation.tripId,
    );
    return this.readModels.buildWorkflowResponse(reservation, remainingSeats);
  }
}
