import {
  BadRequestException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ReservationStatus, TripStatus } from '@prisma/client';
import { createHash } from 'crypto';
import { AppErrorCode } from '../../common/errors/app-error-codes';
import { AppException } from '../../common/errors/app-exception';
import { PrismaService } from '../../prisma/prisma.service';
import { CreatePaymentIntentDto } from '../dto/create-payment-intent.dto';
import {
  CreatePaymentIntentInput,
  NormalizedCreateIntentInput,
  PayableReservation,
} from './payment-intent.types';

const ACCEPTED_PAYMENT_PENDING_STATUS = ReservationStatus.ACCEPTED_PAYMENT_PENDING;
const ACCEPTED_PAYMENT_PENDING_STATUSES: ReservationStatus[] = [
  ACCEPTED_PAYMENT_PENDING_STATUS,
];

@Injectable()
export class PaymentIntentInputService {
  constructor(private readonly prisma: PrismaService) {}

  async normalizeCreateIntentInput(
    passengerId: string,
    dto: CreatePaymentIntentInput,
  ): Promise<NormalizedCreateIntentInput> {
    const method = dto.method;
    if (
      method !== 'card' &&
      method !== 'apple-pay' &&
      method !== 'google-pay' &&
      method !== 'wallet'
    ) {
      throw new BadRequestException(
        'Methode de paiement invalide. Valeurs autorisees: card, apple-pay, google-pay, wallet',
      );
    }

    if ('reservationId' in dto && typeof dto.reservationId === 'string') {
      const reservationId = dto.reservationId.trim();
      if (!reservationId || !this.isUuidV4(reservationId)) {
        throw new BadRequestException('reservationId doit etre un UUID v4 valide');
      }
      return { reservationId, method };
    }

    const tripId =
      'tripId' in dto && typeof dto.tripId === 'string' ? dto.tripId.trim() : '';
    if (!tripId || !this.isUuidV4(tripId)) {
      throw new BadRequestException('tripId legacy doit etre un UUID v4 valide');
    }

    const legacyReservation = await this.prisma.reservation.findUnique({
      where: { passengerId_tripId: { passengerId, tripId } },
      select: { id: true, seatsReserved: true },
    });

    if (!legacyReservation) {
      throw new NotFoundException('Reservation introuvable pour ce trajet');
    }

    if ('seats' in dto && dto.seats !== undefined) {
      if (!Number.isInteger(dto.seats) || dto.seats < 1) {
        throw new BadRequestException(
          'seats legacy doit etre un entier superieur ou egal a 1',
        );
      }
      if (dto.seats !== legacyReservation.seatsReserved) {
        throw new BadRequestException(
          'Le nombre de places fourni ne correspond pas a la reservation',
        );
      }
    }

    return { reservationId: legacyReservation.id, method };
  }

  async resolveReservationSeatsForIdempotency(
    reservationId: string,
  ): Promise<number> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      select: { seatsReserved: true },
    });

    if (!reservation) {
      throw new NotFoundException('Reservation introuvable');
    }

    return reservation.seatsReserved;
  }

  buildCreateIntentScope(
    passengerId: string,
    reservationId: string,
    method: CreatePaymentIntentDto['method'],
    seats: number,
  ): string {
    const fingerprint = createHash('sha256')
      .update(`${method}:${seats}`)
      .digest('hex')
      .slice(0, 16);
    return `payments:create-intent:${passengerId}:${reservationId}:${fingerprint}`;
  }

  async resolvePayableReservation(
    passengerId: string,
    reservationId: string,
  ): Promise<PayableReservation> {
    const now = new Date();

    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      select: {
        id: true,
        passengerId: true,
        tripId: true,
        seatsReserved: true,
        status: true,
        expiresAt: true,
        trip: {
          select: {
            id: true,
            status: true,
            driverId: true,
            price: true,
            departureTime: true,
            totalSeats: true,
            availableSeats: true,
            bookedSeats: true,
          },
        },
      },
    });

    if (!reservation) throw new NotFoundException('Reservation introuvable');
    if (reservation.passengerId !== passengerId) {
      throw new ForbiddenException(
        'Cette reservation n appartient pas au passager courant',
      );
    }

    if (
      ACCEPTED_PAYMENT_PENDING_STATUSES.includes(reservation.status) &&
      reservation.expiresAt &&
      reservation.expiresAt.getTime() <= now.getTime()
    ) {
      await this.expireReservationIfAcceptedPending(reservation.id, now);
      throw new AppException(
        AppErrorCode.RESERVATION_EXPIRED,
        'Reservation expiree: paiement hors delai',
        HttpStatus.CONFLICT,
      );
    }

    if (reservation.status === ReservationStatus.EXPIRED) {
      throw new AppException(
        AppErrorCode.RESERVATION_EXPIRED,
        'Reservation expiree: impossible de creer un paiement',
        HttpStatus.CONFLICT,
      );
    }

    if (!ACCEPTED_PAYMENT_PENDING_STATUSES.includes(reservation.status)) {
      throw new AppException(
        AppErrorCode.RESERVATION_NOT_PAYABLE,
        `Reservation non payable pour creation d intent (status=${reservation.status})`,
        HttpStatus.CONFLICT,
      );
    }

    if (
      reservation.trip.status !== TripStatus.ACTIVE &&
      reservation.trip.status !== TripStatus.COMPLETED
    ) {
      await this.expireReservationIfAcceptedPending(reservation.id, now);
      throw new AppException(
        AppErrorCode.TRIP_EXPIRED,
        'Le trajet associe n est plus actif',
        HttpStatus.CONFLICT,
      );
    }

    if (reservation.trip.departureTime.getTime() <= now.getTime()) {
      await this.expireReservationIfAcceptedPending(reservation.id, now);
      throw new AppException(
        AppErrorCode.TRIP_EXPIRED,
        'Le depart du trajet est depasse',
        HttpStatus.CONFLICT,
      );
    }

    if (reservation.trip.driverId === passengerId) {
      throw new ForbiddenException(
        'Le conducteur ne peut pas payer sa propre reservation',
      );
    }

    if (!Number.isInteger(reservation.seatsReserved) || reservation.seatsReserved < 1) {
      throw new BadRequestException(
        'Nombre de places invalide sur la reservation',
      );
    }

    if (reservation.seatsReserved > reservation.trip.availableSeats) {
      throw new AppException(
        AppErrorCode.NOT_ENOUGH_SEATS,
        'Nombre de places insuffisant sur le trajet pour creer le paiement',
        HttpStatus.CONFLICT,
      );
    }

    const reservationStillFitsCapacity =
      await this.isReservationStillWithinTripCapacity({
        tripId: reservation.tripId,
        reservationId: reservation.id,
        reservationSeats: reservation.seatsReserved,
        tripCapacitySnapshot: {
          totalSeats: reservation.trip.totalSeats,
          availableSeats: reservation.trip.availableSeats,
          bookedSeats: reservation.trip.bookedSeats,
        },
        now,
      });

    if (!reservationStillFitsCapacity) {
      await this.expireReservationIfAcceptedPending(reservation.id, now);
      throw new AppException(
        AppErrorCode.NOT_ENOUGH_SEATS,
        'Nombre de places insuffisant pour finaliser cette reservation',
        HttpStatus.CONFLICT,
      );
    }

    return {
      id: reservation.id,
      tripId: reservation.tripId,
      seatsReserved: reservation.seatsReserved,
      trip: reservation.trip,
    };
  }

  private async expireReservationIfAcceptedPending(
    reservationId: string,
    _now: Date,
  ): Promise<void> {
    await this.prisma.reservation.updateMany({
      where: {
        id: reservationId,
        status: { in: ACCEPTED_PAYMENT_PENDING_STATUSES },
      },
      data: { status: ReservationStatus.EXPIRED, expiresAt: null },
    });
  }

  private async isReservationStillWithinTripCapacity(input: {
    tripId: string;
    reservationId: string;
    reservationSeats: number;
    tripCapacitySnapshot: {
      totalSeats: number | null;
      availableSeats: number;
      bookedSeats: number;
    };
    now: Date;
  }): Promise<boolean> {
    const consumedAgg = await this.prisma.reservation.aggregate({
      where: {
        tripId: input.tripId,
        OR: [
          { status: ReservationStatus.CONFIRMED },
          {
            status: { in: ACCEPTED_PAYMENT_PENDING_STATUSES },
            OR: [{ expiresAt: null }, { expiresAt: { gt: input.now } }],
          },
        ],
      },
      _sum: { seatsReserved: true },
    });

    const consumedSeats = consumedAgg._sum.seatsReserved ?? 0;
    const capacity =
      typeof input.tripCapacitySnapshot.totalSeats === 'number'
        ? input.tripCapacitySnapshot.totalSeats
        : input.tripCapacitySnapshot.availableSeats +
          input.tripCapacitySnapshot.bookedSeats;

    const consumedWithoutCurrentReservation = Math.max(
      0,
      consumedSeats - input.reservationSeats,
    );
    const seatsStillAvailableForCurrentReservation = Math.max(
      0,
      capacity - consumedWithoutCurrentReservation,
    );

    return seatsStillAvailableForCurrentReservation >= input.reservationSeats;
  }

  private isUuidV4(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    );
  }
}
