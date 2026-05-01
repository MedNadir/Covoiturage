import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ReservationStatus, Trip } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GeocodingService } from '../geocoding/geocoding.service';
import { UsersService } from '../users/users.service';
import { CreateTripDto } from './create-trip.dto';
import { UpdateTripDto } from './update-trip.dto';
import { DuplicateTripDto } from './duplicate-trip.dto';
import { TripAuthorizationService } from './trip-authorization.service';
import { TripRecurringService } from './trip-recurring.service';
import type { TripWithDriver } from './trip.types';
import { MAX_DUPLICATE_COUNT } from './trip.constants';

const DRIVER_SELECT = {
  select: { id: true, firstName: true, lastName: true, email: true },
} as const;

const ACCEPTED_PAYMENT_PENDING_STATUS = ReservationStatus.ACCEPTED_PAYMENT_PENDING;

/**
 * TripLifecycleService
 *
 * Rôle :
 *   Cycle de vie d'un trip côté conducteur : création, mise à jour,
 *   duplication, annulation. Géocode les adresses au passage et
 *   gère les invariants de transition (un trip avec réservations
 *   confirmées ne peut pas être supprimé sauf annulation cascadée).
 *
 * Points d'attention :
 *   - Sécurité : `tripAuthorizationService` vérifie systématiquement
 *     que le caller est bien le conducteur du trip.
 *   - Géocodage : appel best-effort, l'erreur ne bloque pas la création.
 */
@Injectable()
export class TripLifecycleService {
  private readonly logger = new Logger(TripLifecycleService.name);
  private legacyCapacityFallbackLogged = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly geocodingService: GeocodingService,
    private readonly usersService: UsersService,
    private readonly tripAuthorizationService: TripAuthorizationService,
    private readonly tripRecurringService: TripRecurringService,
  ) {}

  async createTrip(
    dto: CreateTripDto,
    driverId: string,
  ): Promise<TripWithDriver | TripWithDriver[]> {
    const user =
      await this.tripAuthorizationService.ensureActiveDriver(driverId);

    const departureTimes =
      this.tripRecurringService.normalizeDepartureTimes(dto);
    const conflicts = await this.prisma.trip.findMany({
      where: {
        driverId: user.id,
        departureTime: { in: departureTimes },
      },
      select: { id: true, departureTime: true },
    });

    if (conflicts.length) {
      throw new ConflictException(
        'Un trajet est deja planifie a cette date pour ce conducteur',
      );
    }

    const routeGeometry = await this.geocodingService.getRouteGeometry(
      dto.departureLng,
      dto.departureLat,
      dto.destinationLng,
      dto.destinationLat,
    );

    const declaredCapacity = dto.totalSeats ?? dto.availableSeats;
    const recurringMeta = this.tripRecurringService.buildRecurringMetadata(
      dto,
      departureTimes,
    );

    const createOperations = departureTimes.map((departureTime) =>
      this.prisma.trip.create({
        data: {
          departureLabel: dto.departureLabel,
          departureLat: dto.departureLat,
          departureLng: dto.departureLng,
          destinationLabel: dto.destinationLabel,
          destinationLat: dto.destinationLat,
          destinationLng: dto.destinationLng,
          routeGeometry,
          departureTime,
          totalSeats: declaredCapacity,
          bookedSeats: 0,
          availableSeats: declaredCapacity,
          price: dto.price ?? 0,
          driverId: user.id,
          status: 'ACTIVE',
          isRecurring: recurringMeta.isRecurring,
          recurringDays: recurringMeta.recurringDays,
          groupId: recurringMeta.groupId,
        },
        include: { driver: DRIVER_SELECT },
      }),
    );

    const createdTrips = await this.prisma.$transaction(createOperations);

    this.logger.log(
      `Trajet(s) crees (${createdTrips.length}) par conducteur [id=${driverId}]${recurringMeta.isRecurring ? ` [groupe=${recurringMeta.groupId}]` : ''}`,
    );
    await this.notifyUsersAboutNewTrips(createdTrips, driverId);

    const normalized = this.tripRecurringService.normalizeTrips(createdTrips);
    return normalized.length === 1 ? normalized[0] : normalized;
  }

  private async notifyUsersAboutNewTrips(
    createdTrips: Array<
      Trip & {
        driver: {
          id: string;
          firstName: string | null;
          lastName: string | null;
          email: string;
        };
      }
    >,
    driverId: string,
  ): Promise<void> {
    if (createdTrips.length === 0) {
      return;
    }

    const recipients = await this.prisma.user.findMany({
      where: {
        id: { not: driverId },
        isActive: true,
        notifBooking: true,
      },
      select: { id: true },
      take: 200,
    });

    if (recipients.length === 0) {
      return;
    }

    const firstTrip = createdTrips[0];
    const routeLabel = `${firstTrip.departureLabel} -> ${firstTrip.destinationLabel}`;
    const title =
      createdTrips.length > 1
        ? `${createdTrips.length} nouveaux trajets disponibles`
        : 'Nouveau trajet disponible';
    const message =
      createdTrips.length > 1
        ? `${createdTrips.length} trajets viennent d'etre publies, dont ${routeLabel}`
        : `Un nouveau trajet a ete publie: ${routeLabel}`;

    const results = await Promise.allSettled(
      recipients.map((recipient) =>
        this.usersService.createNotificationForUser(recipient.id, {
          type: 'booking',
          title,
          message,
          actionUrl: '/dashboard',
        }),
      ),
    );

    const failedCount = results.filter(
      (result) => result.status === 'rejected',
    ).length;

    if (failedCount > 0) {
      this.logger.warn(
        `trip_create_notification_partial_failure:driver=${driverId}:recipients=${recipients.length}:failed=${failedCount}`,
      );
    }
  }

  async deleteTrip(tripId: string, userId: string): Promise<void> {
    await this.tripAuthorizationService.ensureOwnedTripForActiveDriver(
      tripId,
      userId,
    );

    const confirmedReservations = await this.prisma.reservation.count({
      where: { tripId, status: { in: ['CONFIRMED'] } },
    });

    if (confirmedReservations > 0) {
      throw new ForbiddenException(
        'Impossible de supprimer un trajet contenant des reservations confirmees',
      );
    }

    await this.prisma.$transaction(async (prisma) => {
      await prisma.reservation.updateMany({
        where: {
          tripId,
          status: {
            in: [
              'PENDING',
              ACCEPTED_PAYMENT_PENDING_STATUS,
              'CONFIRMED',
            ],
          },
        },
        data: { status: 'CANCELLED' },
      });

      await prisma.trip.delete({ where: { id: tripId } });
    });

    this.logger.log(
      `Trajet supprime [id=${tripId}] par conducteur [id=${userId}]`,
    );
  }

  async cancelTrip(
    tripId: string,
    userId: string,
  ): Promise<TripWithDriver & { recurringDays: string[] | null }> {
    const trip =
      await this.tripAuthorizationService.ensureOwnedTripForActiveDriver(
        tripId,
        userId,
      );

    if (trip.status === 'CANCELLED') {
      throw new ForbiddenException('Ce trajet est deja annule');
    }
    if (trip.status === 'COMPLETED') {
      throw new ForbiddenException('Un trajet termine ne peut pas etre annule');
    }

    const [cancelled] = await this.prisma.$transaction([
      this.prisma.trip.update({
        where: { id: tripId },
        data: { status: 'CANCELLED' },
        include: { driver: DRIVER_SELECT },
      }),
      this.prisma.reservation.updateMany({
        where: {
          tripId,
          status: {
            in: [
              'PENDING',
              ACCEPTED_PAYMENT_PENDING_STATUS,
              'CONFIRMED',
            ],
          },
        },
        data: { status: 'CANCELLED' },
      }),
    ]);

    this.logger.log(
      `Trajet annule [id=${tripId}] par conducteur [id=${userId}]`,
    );
    return this.tripRecurringService.normalizeTrip(cancelled as TripWithDriver);
  }

  async updateTrip(
    tripId: string,
    dto: UpdateTripDto,
    userId: string,
  ): Promise<TripWithDriver & { recurringDays: string[] | null }> {
    const trip =
      await this.tripAuthorizationService.ensureOwnedTripForActiveDriver(
        tripId,
        userId,
      );

    const depChanged =
      (dto.departureLat !== undefined &&
        dto.departureLat !== trip.departureLat) ||
      (dto.departureLng !== undefined &&
        dto.departureLng !== trip.departureLng);

    const destChanged =
      (dto.destinationLat !== undefined &&
        dto.destinationLat !== trip.destinationLat) ||
      (dto.destinationLng !== undefined &&
        dto.destinationLng !== trip.destinationLng);

    const routeGeometry =
      depChanged || destChanged
        ? await this.geocodingService.getRouteGeometry(
            dto.departureLng ?? trip.departureLng,
            dto.departureLat ?? trip.departureLat,
            dto.destinationLng ?? trip.destinationLng,
            dto.destinationLat ?? trip.destinationLat,
          )
        : (trip.routeGeometry as Prisma.InputJsonValue);

    const nextDepartureTime = dto.departureTime
      ? new Date(dto.departureTime)
      : trip.departureTime;

    if (nextDepartureTime.getTime() !== trip.departureTime.getTime()) {
      const conflict = await this.prisma.trip.findFirst({
        where: {
          driverId: trip.driverId,
          id: { not: tripId },
          departureTime: nextDepartureTime,
        },
        select: { id: true },
      });

      if (conflict) {
        throw new ConflictException(
          'Un autre trajet de ce conducteur existe deja a cette date/heure',
        );
      }
    }

    const data: Prisma.TripUncheckedUpdateInput = {
      departureLabel: dto.departureLabel ?? trip.departureLabel,
      departureLat: dto.departureLat ?? trip.departureLat,
      departureLng: dto.departureLng ?? trip.departureLng,
      destinationLabel: dto.destinationLabel ?? trip.destinationLabel,
      destinationLat: dto.destinationLat ?? trip.destinationLat,
      destinationLng: dto.destinationLng ?? trip.destinationLng,
      routeGeometry,
      departureTime: nextDepartureTime,
      price: dto.price ?? trip.price,
    };

    const capacityOverride =
      dto.totalSeats ??
      dto.availableSeats ??
      trip.totalSeats ??
      this.resolveLegacyCapacity(tripId, trip.availableSeats, trip.bookedSeats);
    const mustRecalculateSeats =
      dto.totalSeats !== undefined || dto.availableSeats !== undefined;

    if (mustRecalculateSeats) {
      const acceptedAgg = await this.prisma.reservation.aggregate({
        where: { tripId, status: { in: ['CONFIRMED'] } },
        _sum: { seatsReserved: true },
      });
      const booked = acceptedAgg._sum.seatsReserved ?? 0;

      if (capacityOverride < booked) {
        throw new BadRequestException(
          'Impossible de fixer moins de places que les reservations confirmees',
        );
      }

      data.totalSeats = capacityOverride;
      data.bookedSeats = booked;
      data.availableSeats = Math.max(capacityOverride - booked, 0);

      if (trip.status === 'ACTIVE' && data.availableSeats === 0) {
        data.status = 'COMPLETED';
      }

      if (trip.status === 'COMPLETED' && data.availableSeats > 0) {
        data.status = 'ACTIVE';
      }
    }

    const updated = await this.prisma.trip.update({
      where: { id: tripId },
      data,
      include: { driver: DRIVER_SELECT },
    });

    this.logger.log(
      `Trajet modifie [id=${tripId}] par conducteur [id=${userId}]`,
    );
    return this.tripRecurringService.normalizeTrip(updated as TripWithDriver);
  }

  async duplicateTrip(
    tripId: string,
    dto: DuplicateTripDto,
    driverId: string,
  ): Promise<TripWithDriver[]> {
    return this.prisma.$transaction(async (tx) => {
      const trip = await tx.trip.findUnique({
        where: { id: tripId },
        include: { driver: DRIVER_SELECT },
      });

      if (!trip) throw new NotFoundException('Trajet introuvable');
      this.tripAuthorizationService.assertTripOwner(trip, driverId);
      this.tripAuthorizationService.assertTripIsActiveForDuplication(trip);

      const departureTimes = await this.validateDuplicate(
        trip,
        dto.newDates,
        tx,
      );

      const clones: TripWithDriver[] = [];
      for (const iso of departureTimes) {
        const clone = await this.cloneTrip(trip, iso, tx);
        clones.push(clone);
      }

      this.logger.log(
        `Trajet [id=${tripId}] duplique ${clones.length} fois par conducteur [id=${driverId}]`,
      );

      return this.tripRecurringService.normalizeTrips(clones);
    });
  }

  async validateDuplicate(
    trip: Trip,
    newDates: string[],
    tx: Prisma.TransactionClient,
  ): Promise<string[]> {
    if (!newDates?.length) {
      throw new BadRequestException('Au moins une nouvelle date est requise');
    }

    if (newDates.length > MAX_DUPLICATE_COUNT) {
      throw new BadRequestException(
        `Maximum ${MAX_DUPLICATE_COUNT} duplications par requete`,
      );
    }

    const normalized = newDates.map((value) => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) {
        throw new BadRequestException('Format de date invalide');
      }
      if (date.getTime() <= Date.now()) {
        throw new BadRequestException(
          'Les nouvelles dates doivent etre planifiees dans le futur',
        );
      }
      return date.toISOString();
    });

    const unique = Array.from(new Set(normalized));
    if (unique.length !== normalized.length) {
      throw new BadRequestException(
        'Les dates de duplication doivent etre uniques',
      );
    }

    const conflicts = await tx.trip.findMany({
      where: {
        driverId: trip.driverId,
        departureTime: { in: unique.map((iso) => new Date(iso)) },
      },
      select: { id: true, departureTime: true },
    });

    if (conflicts.length > 0) {
      throw new ConflictException(
        'Un trajet existe deja pour au moins une des dates demandees',
      );
    }

    return unique;
  }

  async cloneTrip(
    source: Trip,
    departureTimeIso: string,
    tx: Prisma.TransactionClient,
  ): Promise<TripWithDriver> {
    const capacity =
      source.totalSeats ??
      this.resolveLegacyCapacity(source.id, source.availableSeats, source.bookedSeats);

    const cloned = await tx.trip.create({
      data: {
        departureLabel: source.departureLabel,
        departureLat: source.departureLat,
        departureLng: source.departureLng,
        destinationLabel: source.destinationLabel,
        destinationLat: source.destinationLat,
        destinationLng: source.destinationLng,
        routeGeometry: source.routeGeometry as Prisma.InputJsonValue,
        departureTime: new Date(departureTimeIso),
        totalSeats: capacity,
        availableSeats: capacity,
        bookedSeats: 0,
        price: source.price,
        driverId: source.driverId,
        status: 'ACTIVE',
      },
      include: { driver: DRIVER_SELECT },
    });

    return cloned as TripWithDriver;
  }

  async updateSeatsAfterReservation(
    tripId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const prisma = tx ?? this.prisma;

    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
      select: {
        id: true,
        totalSeats: true,
        availableSeats: true,
        status: true,
      },
    });

    if (!trip) throw new NotFoundException('Trajet introuvable');

    const acceptedAgg = await prisma.reservation.aggregate({
      where: { tripId, status: { in: ['CONFIRMED'] } },
      _sum: { seatsReserved: true },
    });

    const booked = acceptedAgg._sum.seatsReserved ?? 0;
    const baseCapacity =
      trip.totalSeats ??
      this.resolveLegacyCapacity(trip.id, trip.availableSeats, booked);
    const remaining = Math.max(baseCapacity - booked, 0);

    let status = trip.status;
    if (trip.status === 'ACTIVE' && remaining === 0) status = 'COMPLETED';
    if (trip.status === 'COMPLETED' && remaining > 0) status = 'ACTIVE';

    await prisma.trip.update({
      where: { id: tripId },
      data: {
        bookedSeats: booked,
        availableSeats: remaining,
        status,
      },
    });
  }

  private resolveLegacyCapacity(
    tripId: string,
    availableSeats: number,
    bookedSeats: number,
  ): number {
    const capacity = availableSeats + bookedSeats;
    if (!this.legacyCapacityFallbackLogged) {
      this.legacyCapacityFallbackLogged = true;
      this.logger.warn(
        `legacy_totalSeats_fallback_used trip=${tripId} resolvedCapacity=${capacity}`,
      );
    }
    return capacity;
  }
}
