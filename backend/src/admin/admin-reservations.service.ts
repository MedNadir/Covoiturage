import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { resolveAdminPagination } from './admin-pagination.util';
import { AdminPaginationDto } from './dto/admin-pagination.dto';

@Injectable()
export class AdminReservationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listReservations(pagination?: AdminPaginationDto) {
    const page = resolveAdminPagination(pagination);

    return this.prisma.reservation.findMany({
      select: {
        id: true,
        status: true,
        seatsReserved: true,
        expiresAt: true,
        createdAt: true,
        passenger: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        trip: {
          select: {
            id: true,
            departureLabel: true,
            destinationLabel: true,
            departureTime: true,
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
            id: true,
            status: true,
            amount: true,
            currency: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: page.skip,
      take: page.take,
    });
  }

  async getReservationById(reservationId: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      select: {
        id: true,
        status: true,
        seatsReserved: true,
        expiresAt: true,
        createdAt: true,
        passenger: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        trip: {
          select: {
            id: true,
            status: true,
            departureLabel: true,
            destinationLabel: true,
            departureTime: true,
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
            id: true,
            status: true,
            amount: true,
            currency: true,
            paymentIntentId: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reservation introuvable');
    }

    return reservation;
  }
}
