import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTripDto } from './create-trip.dto';
import { SearchTripsDto } from './trip-search.dto';
import { UpdateTripDto } from './update-trip.dto';
import { DuplicateTripDto } from './duplicate-trip.dto';
import { TripMatchingService } from './trip-matching.service';
import { TripRecurringService } from './trip-recurring.service';
import { TripQueryService } from './trip-query.service';
import { TripLifecycleService } from './trip-lifecycle.service';
import type { TripMatchResult, TripWithDriver } from './trip.types';

const DRIVER_SELECT = {
  select: { id: true, firstName: true, lastName: true, email: true },
} as const;

/**
 * TripService
 *
 * Rôle :
 *   Façade CRUD des trajets : création, mise à jour, duplication, lecture.
 *   Orchestre les sous-services spécialisés (matching, recurring, lifecycle,
 *   query) sans dupliquer la logique.
 *
 * Invariants métier :
 *   - Le conducteur (driverId) ne peut pas réserver son propre trajet.
 *   - totalSeats >= bookedSeats à tout moment.
 *   - availableSeats = totalSeats - bookedSeats (synchronisé via
 *     TripInventoryService côté payment, sous advisory lock).
 *   - Un trip dont la departureTime est passée n'est plus réservable.
 */
@Injectable()
export class TripService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tripMatchingService: TripMatchingService,
    private readonly tripRecurringService: TripRecurringService,
    private readonly tripQueryService: TripQueryService,
    private readonly tripLifecycleService: TripLifecycleService,
  ) {}

  async createTrip(
    dto: CreateTripDto,
    driverId: string,
  ): Promise<TripWithDriver | TripWithDriver[]> {
    return this.tripLifecycleService.createTrip(dto, driverId);
  }

  async findAll(
    query: SearchTripsDto = {},
    currentUserId?: string,
  ): Promise<TripWithDriver[]> {
    return this.tripQueryService.findAll(query, currentUserId);
  }

  async findByDriverId(driverId: string): Promise<TripWithDriver[]> {
    const trips = await this.prisma.trip.findMany({
      where: {
        driverId,
        status: 'ACTIVE',
      },
      include: { driver: { select: { id: true, firstName: true, lastName: true, email: true } } },
      orderBy: { departureTime: 'asc' },
    });
    return trips as TripWithDriver[];
  }

  async findHistoryByDriverId(driverId: string): Promise<TripWithDriver[]> {
    const now = new Date();
    const trips = await this.prisma.trip.findMany({
      where: {
        driverId,
        OR: [
          { status: { in: ['CANCELLED', 'COMPLETED'] } },
          { departureTime: { lt: now } },
        ],
      },
      include: { driver: { select: { id: true, firstName: true, lastName: true, email: true } } },
      orderBy: { departureTime: 'desc' },
      take: 100,
    });
    return trips as TripWithDriver[];
  }

  async findMatches(query: SearchTripsDto = {}): Promise<TripMatchResult[]> {
    const candidateTrips = await this.findAll({
      from: query.from,
      to: query.to,
      date: query.date,
      dateMin: query.dateMin,
      dateMax: query.dateMax,
      tzOffsetMinutes: query.tzOffsetMinutes,
      tzOffsetMinutesStart: query.tzOffsetMinutesStart,
      tzOffsetMinutesEnd: query.tzOffsetMinutesEnd,
      departureLat: query.departureLat,
      departureLng: query.departureLng,
      destinationLat: query.destinationLat,
      destinationLng: query.destinationLng,
      radiusKm: query.radiusKm,
      seatsMin: query.seatsMin,
      priceMax: query.priceMax,
      page: 1,
      limit: Math.min(query.limit ?? 20, 100),
      sort: query.sort ?? 'departure_asc',
    });
    const context = await this.tripQueryService.buildSearchContext(query);
    return this.tripMatchingService.rankTrips(
      candidateTrips,
      query,
      context.departureLocation,
      context.destinationLocation,
      context.dayRange,
    );
  }

  async findOne(
    tripId: string,
  ): Promise<TripWithDriver & { recurringDays: string[] | null }> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: { driver: DRIVER_SELECT },
    });
    if (!trip) throw new NotFoundException('Trajet introuvable');
    return this.tripRecurringService.normalizeTrip(trip as TripWithDriver);
  }

  async deleteTrip(tripId: string, userId: string): Promise<void> {
    return this.tripLifecycleService.deleteTrip(tripId, userId);
  }

  async cancelTrip(
    tripId: string,
    userId: string,
  ): Promise<TripWithDriver & { recurringDays: string[] | null }> {
    return this.tripLifecycleService.cancelTrip(tripId, userId);
  }

  async updateTrip(
    tripId: string,
    dto: UpdateTripDto,
    userId: string,
  ): Promise<TripWithDriver & { recurringDays: string[] | null }> {
    return this.tripLifecycleService.updateTrip(tripId, dto, userId);
  }

  async duplicateTrip(
    tripId: string,
    dto: DuplicateTripDto,
    driverId: string,
  ): Promise<TripWithDriver[]> {
    return this.tripLifecycleService.duplicateTrip(tripId, dto, driverId);
  }

  async updateSeatsAfterReservation(
    tripId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    return this.tripLifecycleService.updateSeatsAfterReservation(tripId, tx);
  }
}
