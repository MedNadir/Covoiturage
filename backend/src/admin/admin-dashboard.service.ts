import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardStats() {
    const [totalUsers, totalTrips, totalReservations, totalPayments, activeTrips, pendingReservations, succeededPayments] =
      await this.prisma.$transaction([
        this.prisma.user.count(),
        this.prisma.trip.count(),
        this.prisma.reservation.count(),
        this.prisma.payment.count(),
        this.prisma.trip.count({ where: { status: 'ACTIVE' } }),
        this.prisma.reservation.count({ where: { status: 'PENDING' } }),
        this.prisma.payment.count({ where: { status: 'succeeded' } }),
      ]);

    return {
      totalUsers,
      totalTrips,
      totalReservations,
      totalPayments,
      activeTrips,
      pendingReservations,
      succeededPayments,
    };
  }
}
