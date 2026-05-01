import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ReservationStatus, TripStatus } from '@prisma/client';
import {
  ACCEPTED_PENDING_STATUSES,
  ACCEPTED_PAYMENT_PENDING_STATUS,
} from './reservation.types';

@Injectable()
export class ReservationValidationService {
  validateSeats(seats: number): void {
    if (!Number.isInteger(seats) || seats < 1) {
      throw new BadRequestException(
        'Le nombre de places doit etre un entier superieur ou egal a 1',
      );
    }
  }

  assertTripExists<T>(trip: T | null): asserts trip is T {
    if (!trip) {
      throw new NotFoundException('Trajet introuvable');
    }
  }

  assertTripIsReservable(status: TripStatus): void {
    if (status !== TripStatus.ACTIVE) {
      throw new ForbiddenException("Ce trajet n'est plus reservable");
    }
  }

  assertTripIsActive(status: TripStatus): void {
    if (status !== TripStatus.ACTIVE) {
      throw new ForbiddenException("Le trajet n'est plus actif");
    }
  }

  assertPassengerIsNotDriver(passengerId: string, driverId: string): void {
    if (driverId === passengerId) {
      throw new ForbiddenException(
        'Le conducteur ne peut pas reserver son propre trajet',
      );
    }
  }

  assertDriverOwnsTrip(expectedDriverId: string, actualDriverId: string): void {
    if (expectedDriverId !== actualDriverId) {
      throw new ForbiddenException(
        'Seul le conducteur du trajet peut accepter cette demande',
      );
    }
  }

  assertDriverOwnsTripForReject(
    expectedDriverId: string,
    actualDriverId: string,
  ): void {
    if (expectedDriverId !== actualDriverId) {
      throw new ForbiddenException(
        'Seul le conducteur du trajet peut refuser cette demande',
      );
    }
  }

  assertPassengerOwnsReservation(
    expectedPassengerId: string,
    actualPassengerId: string,
  ): void {
    if (expectedPassengerId !== actualPassengerId) {
      throw new ForbiddenException(
        "Vous n'etes pas le proprietaire de cette reservation",
      );
    }
  }

  assertPendingReservationForAccept(status: ReservationStatus): void {
    if (status !== ReservationStatus.PENDING) {
      throw new ConflictException(
        'Seules les demandes en attente peuvent etre acceptees',
      );
    }
  }

  assertPendingReservationForReject(status: ReservationStatus): void {
    if (status !== ReservationStatus.PENDING) {
      throw new ConflictException(
        'Seules les demandes en attente peuvent etre refusees',
      );
    }
  }

  assertNotAlreadyCancelled(status: ReservationStatus): void {
    if (status === ReservationStatus.CANCELLED) {
      throw new ConflictException('Cette reservation est deja annulee');
    }
  }

  assertAcceptedPendingForConfirmation(status: ReservationStatus): void {
    if (!ACCEPTED_PENDING_STATUSES.includes(status)) {
      throw new BadRequestException(
        'Reservation must be ACCEPTED_PAYMENT_PENDING before confirmation',
      );
    }
  }

  assertAcceptedNotExpired(status: ReservationStatus, expiresAt: Date | null): void {
    if (
      ACCEPTED_PENDING_STATUSES.includes(status) &&
      expiresAt &&
      expiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException('Reservation expiree: paiement hors delai');
    }
  }

  assertRemainingSeatsAvailable(remaining: number): void {
    if (remaining <= 0) {
      throw new ConflictException('Plus aucune place disponible pour ce trajet');
    }
  }

  assertRequestedSeatsWithinRemaining(seats: number, remaining: number): void {
    if (seats > remaining) {
      throw new ConflictException(
        `Seulement ${remaining} place${remaining > 1 ? 's' : ''} disponible${remaining > 1 ? 's' : ''}`,
      );
    }
  }

  assertCapacityForAcceptance(
    consumedSeats: number,
    seatsRequested: number,
    capacity: number,
  ): void {
    if (consumedSeats + seatsRequested > capacity) {
      throw new ConflictException(
        "La capacite du trajet est insuffisante pour accepter cette demande",
      );
    }
  }

  assertNotDuplicateReservation(existingReservationId: string | null): void {
    if (existingReservationId) {
      throw new ConflictException(
        'Vous avez deja une demande de reservation pour ce trajet',
      );
    }
  }

  isAcceptedPending(status: ReservationStatus): boolean {
    return status === ACCEPTED_PAYMENT_PENDING_STATUS;
  }
}
