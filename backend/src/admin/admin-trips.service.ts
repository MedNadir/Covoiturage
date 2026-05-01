import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { resolveAdminPagination } from './admin-pagination.util';
import { AdminPaginationDto } from './dto/admin-pagination.dto';

@Injectable()
export class AdminTripsService {
  constructor(private readonly prisma: PrismaService) {}

  async listTrips(pagination?: AdminPaginationDto) {
    const page = resolveAdminPagination(pagination);

    return this.prisma.trip.findMany({
      select: {
        id: true,
        status: true,
        departureTime: true,
        totalSeats: true,
        bookedSeats: true,
        availableSeats: true,
        departureLabel: true,
        destinationLabel: true,
        createdAt: true,
        driver: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: page.skip,
      take: page.take,
    });
  }

  async getTripById(tripId: string) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      select: {
        id: true,
        status: true,
        departureTime: true,
        totalSeats: true,
        bookedSeats: true,
        availableSeats: true,
        departureLabel: true,
        destinationLabel: true,
        departureLat: true,
        departureLng: true,
        destinationLat: true,
        destinationLng: true,
        price: true,
        createdAt: true,
        updatedAt: true,
        driver: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException('Trajet introuvable');
    }

    return trip;
  }
}
