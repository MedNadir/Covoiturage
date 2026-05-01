import { Injectable, NotFoundException } from '@nestjs/common';
import { Reservation } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ReservationCommandService } from './reservation-command.service';
import { ReservationReadModelService } from './reservation-read-model.service';
import { ReservationSeatService } from './reservation-seat.service';
import type {
  DriverReservationWithPassengerTripAndPayment,
  PassengerPayableReservation,
  PassengerReservationWithTripAndPayment,
  ReservationWithPassengerAndTrip,
} from './reservation.types';
import { ACCEPTED_PENDING_STATUSES } from './reservation.types';

@Injectable()
export class ReservationQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commandService: ReservationCommandService,
    private readonly seatService: ReservationSeatService,
    private readonly readModels: ReservationReadModelService,
  ) {}

  async getRemainingSeats(tripId: string): Promise<number> {
    await this.commandService.expireAcceptedReservations();
    return this.seatService.getRemainingSeats(tripId);
  }

  async getReservationForPassenger(
    reservationId: string,
    passengerId: string,
  ): Promise<{ id: string; status: Reservation['status']; expiresAt: string | null }> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        passengerId: true,
      },
    });

    if (!reservation || reservation.passengerId !== passengerId) {
      throw new NotFoundException('Reservation introuvable');
    }

    const normalizedStatus = await this.seatService.normalizeAcceptedReservationStatus(
      reservation.id,
      reservation.status,
      reservation.expiresAt,
    );

    return this.readModels.buildReservationForPassengerResponse(
      reservation,
      normalizedStatus,
    );
  }

  async listPendingForDriver(
    driverId: string,
  ): Promise<ReservationWithPassengerAndTrip[]> {
    const now = new Date();
    const reservations = await this.prisma.reservation.findMany({
      where: {
        status: 'PENDING',
        trip: {
          driverId,
          status: 'ACTIVE',
          departureTime: { gt: now },
        },
      },
      include: {
        passenger: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        trip: {
          include: {
            driver: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return reservations.filter((reservation) => {
      return reservation.trip.availableSeats >= reservation.seatsReserved;
    }) as ReservationWithPassengerAndTrip[];
  }

  async listPayableForPassenger(
    passengerId: string,
  ): Promise<PassengerPayableReservation[]> {
    await this.commandService.expireAcceptedReservations();

    const records = await this.prisma.reservation.findMany({
      where: {
        passengerId,
        status: { in: ACCEPTED_PENDING_STATUSES },
        trip: {
          status: { in: ['ACTIVE', 'COMPLETED'] },
        },
        AND: [
          {
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          {
            OR: [
              { payment: { is: null } },
              { payment: { is: { status: { not: 'succeeded' } } } },
            ],
          },
        ],
      },
      include: {
        passenger: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        trip: {
          include: {
            driver: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
        payment: {
          select: {
            status: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return records.map((record) =>
      this.readModels.mapPayableReservation(record as PassengerPayableReservation),
    );
  }

  async listForPassenger(
    passengerId: string,
  ): Promise<PassengerReservationWithTripAndPayment[]> {
    await this.commandService.expireAcceptedReservations();

    const records = await this.prisma.reservation.findMany({
      where: { passengerId },
      include: {
        passenger: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        trip: {
          include: {
            driver: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
        payment: {
          select: {
            status: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return records.map((record) =>
      this.readModels.mapPassengerReservation(
        record as PassengerReservationWithTripAndPayment,
      ),
    );
  }

  async listForDriver(
    driverId: string,
  ): Promise<DriverReservationWithPassengerTripAndPayment[]> {
    await this.commandService.expireAcceptedReservations();

    const records = await this.prisma.reservation.findMany({
      where: {
        trip: { driverId },
      },
      include: {
        passenger: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        trip: {
          include: {
            driver: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
        payment: {
          select: {
            status: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return records.map((record) =>
      this.readModels.mapDriverReservation(
        record as DriverReservationWithPassengerTripAndPayment,
      ),
    );
  }
}
