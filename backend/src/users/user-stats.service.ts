import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UserStatsDto } from './dto/user-stats.dto';

const CO2_PER_KM = 0.25;
const SOLO_CAR_COST_PER_KM = 0.55;

@Injectable()
export class UserStatsService {
  constructor(private readonly prisma: PrismaService) {}

  async getUserStats(userId: string): Promise<UserStatsDto> {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [driverPayments, passengerPayments, passengerPaidTrips, trips] = await Promise.all([
      this.prisma.payment.aggregate({
        where: {
          trip: { driverId: userId },
          status: 'succeeded',
          createdAt: { gte: monthStart },
        },
        _sum: { amount: true },
      }),
      this.prisma.payment.aggregate({
        where: {
          payer: { id: userId },
          status: 'succeeded',
          createdAt: { gte: monthStart },
        },
        _sum: { amount: true },
      }),
      this.prisma.payment.findMany({
        where: {
          payer: { id: userId },
          status: 'succeeded',
          createdAt: { gte: monthStart },
        },
        select: {
          amount: true,
          trip: {
            select: {
              departureLat: true,
              departureLng: true,
              destinationLat: true,
              destinationLng: true,
            },
          },
        },
      }),
      this.prisma.trip.findMany({
        where: {
          driverId: userId,
          status: 'COMPLETED',
        },
        select: {
          departureLat: true,
          departureLng: true,
          destinationLat: true,
          destinationLng: true,
          bookedSeats: true,
        },
      }),
    ]);

    const monthlyEarnings = (driverPayments._sum.amount ?? 0) / 100;
    const monthlyPassengerPaid = (passengerPayments._sum.amount ?? 0) / 100;

    let estimatedSoloCost = 0;
    for (const payment of passengerPaidTrips) {
      const distance = this.calculateDistance(
        payment.trip.departureLat,
        payment.trip.departureLng,
        payment.trip.destinationLat,
        payment.trip.destinationLng,
      );
      estimatedSoloCost += distance * SOLO_CAR_COST_PER_KM;
    }

    const monthlySaved = Math.max(estimatedSoloCost - monthlyPassengerPaid, 0);

    let co2Avoided = 0;
    for (const trip of trips) {
      const distance = this.calculateDistance(
        trip.departureLat,
        trip.departureLng,
        trip.destinationLat,
        trip.destinationLng,
      );
      // CO2 evite = (emissions en solo de chaque passager)
      //             - (emissions du covoiturage avec un seul vehicule)
      //           = bookedSeats * distance * facteur CO2
      // bookedSeats represente les places passagers reservees (hors conducteur).
      const passengersIfSolo = Math.max(trip.bookedSeats, 0);
      co2Avoided += distance * CO2_PER_KM * passengersIfSolo;
    }

    return {
      monthlyEarnings,
      monthlySaved: Math.round(monthlySaved * 100) / 100,
      co2Avoided: Math.round(co2Avoided * 10) / 10,
      completedTripsCount: trips.length,
    };
  }

  private calculateDistance(
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number,
  ): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }
}

