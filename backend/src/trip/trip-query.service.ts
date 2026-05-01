import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Prisma, ReservationStatus } from '@prisma/client';
import { GeocodingService } from '../geocoding/geocoding.service';
import { PrismaService } from '../prisma/prisma.service';
import { TripRecurringService } from './trip-recurring.service';
import { SearchTripsDto } from './trip-search.dto';
import type {
  ResolvedLocationQuery,
  TripSearchContext,
  TripWithDriver,
  UtcDayRange,
} from './trip.types';

const DRIVER_SELECT = {
  select: { id: true, firstName: true, lastName: true, email: true },
} as const;

const ACCEPTED_PAYMENT_PENDING_STATUS = ReservationStatus.ACCEPTED_PAYMENT_PENDING;

type TripSearchIdRow = {
  id: string;
};

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function looksLikePostalCode(value: string): boolean {
  const trimmed = value.trim();
  return (
    /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/.test(trimmed) ||
    /^\d{5}(?:-\d{4})?$/.test(trimmed)
  );
}

function looksLikeStreetAddress(value: string): boolean {
  const trimmed = normalizeText(value);
  return (
    /\d+/.test(trimmed) &&
    /\b(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|rue|chemin|ch|route|autoroute|aut|boul)\b/.test(
      trimmed,
    )
  );
}

function looksLikeAddressQuery(value: string): boolean {
  const trimmed = value.trim();
  return (
    looksLikePostalCode(trimmed) ||
    looksLikeStreetAddress(trimmed) ||
    trimmed.includes(',')
  );
}

function buildBoundingBox(
  latitude: number,
  longitude: number,
  radiusKm: number,
): Omit<ResolvedLocationQuery, 'radiusKm'> {
  const latDelta = radiusKm / 111.32;
  const lngDivider = Math.max(Math.cos((latitude * Math.PI) / 180), 0.2);
  const lngDelta = radiusKm / (111.32 * lngDivider);

  return {
    latitude,
    longitude,
    minLat: latitude - latDelta,
    maxLat: latitude + latDelta,
    minLng: longitude - lngDelta,
    maxLng: longitude + lngDelta,
  };
}

function toMeters(km: number): number {
  return Math.max(1, Math.round(km * 1000));
}

function buildUtcDayRangeFromLocalDate(
  dateYmd: string | undefined,
  tzOffsetMinutes?: number,
  tzOffsetMinutesStart?: number,
  tzOffsetMinutesEnd?: number,
): UtcDayRange | null {
  if (!dateYmd) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd);
  if (!match) return null;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);

  const fallbackOffset =
    typeof tzOffsetMinutes === 'number' && Number.isFinite(tzOffsetMinutes)
      ? tzOffsetMinutes
      : 0;

  const startOffset =
    typeof tzOffsetMinutesStart === 'number' &&
    Number.isFinite(tzOffsetMinutesStart)
      ? tzOffsetMinutesStart
      : fallbackOffset;

  const endOffset =
    typeof tzOffsetMinutesEnd === 'number' &&
    Number.isFinite(tzOffsetMinutesEnd)
      ? tzOffsetMinutesEnd
      : startOffset;

  const startMs =
    Date.UTC(year, monthIndex, day, 0, 0, 0, 0) + startOffset * 60_000;
  const nextDayStartMs =
    Date.UTC(year, monthIndex, day + 1, 0, 0, 0, 0) + endOffset * 60_000;
  const endMs = nextDayStartMs - 1;

  return { startUtc: new Date(startMs), endUtc: new Date(endMs) };
}

function buildUtcRangeFromLocalDateBounds(
  dateMinYmd: string | undefined,
  dateMaxYmd: string | undefined,
  tzOffsetMinutes?: number,
  tzOffsetMinutesStart?: number,
  tzOffsetMinutesEnd?: number,
): UtcDayRange | null {
  const minRange = buildUtcDayRangeFromLocalDate(
    dateMinYmd,
    tzOffsetMinutes,
    tzOffsetMinutesStart,
    tzOffsetMinutesEnd,
  );
  const maxRange = buildUtcDayRangeFromLocalDate(
    dateMaxYmd,
    tzOffsetMinutes,
    tzOffsetMinutesStart,
    tzOffsetMinutesEnd,
  );

  if (!minRange && !maxRange) {
    return null;
  }

  return {
    startUtc: minRange?.startUtc ?? new Date(0),
    endUtc: maxRange?.endUtc ?? new Date('9999-12-31T23:59:59.999Z'),
  };
}

@Injectable()
export class TripQueryService {
  private readonly logger = new Logger(TripQueryService.name);
  private legacyCapacityFallbackLogged = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly geocodingService: GeocodingService,
    private readonly tripRecurringService: TripRecurringService,
  ) {}

  async buildSearchContext(
    query: SearchTripsDto = {},
  ): Promise<TripSearchContext> {
    const from = query.from?.trim();
    const to = query.to?.trim();

    const departureLocationFromCoordinates =
      this.resolveLocationFromCoordinates(
        query.departureLat,
        query.departureLng,
        query.radiusKm,
      );
    const destinationLocationFromCoordinates =
      this.resolveLocationFromCoordinates(
        query.destinationLat,
        query.destinationLng,
        query.radiusKm,
      );
    const [resolvedFrom, resolvedTo] = await Promise.all([
      this.resolveLocationQuery(from),
      this.resolveLocationQuery(to),
    ]);

    return {
      from,
      to,
      departureLocation: departureLocationFromCoordinates ?? resolvedFrom,
      destinationLocation: destinationLocationFromCoordinates ?? resolvedTo,
      dayRange: buildUtcDayRangeFromLocalDate(
        query.date,
        query.tzOffsetMinutes,
        query.tzOffsetMinutesStart,
        query.tzOffsetMinutesEnd,
      ),
    };
  }

  async findAll(
    query: SearchTripsDto = {},
    currentUserId?: string,
  ): Promise<TripWithDriver[]> {
    const context = await this.buildSearchContext(query);
    const now = new Date();
    const seatsMin = query.seatsMin ?? 1;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const view = query.view ?? 'all';
    const departureTimeRange =
      context.dayRange ??
      buildUtcRangeFromLocalDateBounds(
        query.dateMin,
        query.dateMax,
        query.tzOffsetMinutes,
        query.tzOffsetMinutesStart,
        query.tzOffsetMinutesEnd,
      );

    if (
      departureTimeRange &&
      departureTimeRange.startUtc > departureTimeRange.endUtc
    ) {
      return [];
    }

    if ((view === 'driver' || view === 'passenger') && !currentUserId) {
      throw new ForbiddenException(
        'Impossible de filtrer sans utilisateur authentifie',
      );
    }

    const orderBy: Prisma.TripOrderByWithRelationInput =
      query.sort === 'price_asc'
        ? { price: 'asc' }
        : query.sort === 'price_desc'
          ? { price: 'desc' }
          : { departureTime: 'asc' };

    const needsLocationFiltering = Boolean(
      context.from ||
      context.to ||
      context.departureLocation ||
      context.destinationLocation,
    );
    let trips: TripWithDriver[];

    if (needsLocationFiltering) {
      let whereClause = Prisma.sql`
        t."status" = 'ACTIVE'
        AND t."availableSeats" >= ${seatsMin}
        AND t."departureTime" >= ${now}
      `;

      if (view === 'driver') {
        whereClause = Prisma.sql`
          ${whereClause} AND t."driverId" = ${currentUserId!}
        `;
      } else if (view === 'passenger') {
        whereClause = Prisma.sql`
          ${whereClause} AND t."driverId" <> ${currentUserId!}
        `;
      }

      if (typeof query.priceMax === 'number') {
        whereClause = Prisma.sql`
          ${whereClause} AND t."price" <= ${query.priceMax}
        `;
      }

      if (context.dayRange) {
        const exactDayRange = context.dayRange;
        const effectiveStartUtc =
          exactDayRange.startUtc > now
            ? exactDayRange.startUtc
            : now;

        whereClause = Prisma.sql`
          ${whereClause}
          AND t."departureTime" >= ${effectiveStartUtc}
          AND t."departureTime" <= ${exactDayRange.endUtc}
        `;
      } else {
        if (departureTimeRange?.startUtc && departureTimeRange.startUtc > now) {
          whereClause = Prisma.sql`
            ${whereClause}
            AND t."departureTime" >= ${departureTimeRange.startUtc}
          `;
        }
        if (departureTimeRange?.endUtc) {
          whereClause = Prisma.sql`
            ${whereClause}
            AND t."departureTime" <= ${departureTimeRange.endUtc}
          `;
        }
      }

      if (context.from || context.departureLocation) {
        whereClause = Prisma.sql`
          ${whereClause}
          AND ${this.buildTextOrGeoFilter(
            't',
            'departureLabel',
            'departurePoint',
            context.from,
            context.departureLocation,
          )}
        `;
      }

      if (context.to || context.destinationLocation) {
        whereClause = Prisma.sql`
          ${whereClause}
          AND ${this.buildTextOrGeoFilter(
            't',
            'destinationLabel',
            'destinationPoint',
            context.to,
            context.destinationLocation,
          )}
        `;
      }

      const departureDistanceExpr = context.departureLocation
        ? this.buildDistanceExpression(
            't',
            'departurePoint',
            context.departureLocation,
          )
        : null;
      const destinationDistanceExpr = context.destinationLocation
        ? this.buildDistanceExpression(
            't',
            'destinationPoint',
            context.destinationLocation,
          )
        : null;
      const totalDistanceExpr =
        departureDistanceExpr && destinationDistanceExpr
          ? Prisma.sql`${departureDistanceExpr} + ${destinationDistanceExpr}`
          : departureDistanceExpr ?? destinationDistanceExpr;
      const shouldSortByGeoDistance =
        query.sort !== 'price_asc' &&
        query.sort !== 'price_desc' &&
        totalDistanceExpr;

      const sqlOrderBy =
        query.sort === 'price_asc'
          ? Prisma.raw(`t."price" ASC, t."departureTime" ASC, t."id" ASC`)
          : query.sort === 'price_desc'
            ? Prisma.raw(`t."price" DESC, t."departureTime" ASC, t."id" ASC`)
            : shouldSortByGeoDistance
              ? Prisma.sql`
                  ${totalDistanceExpr} ASC,
                  t."departureTime" ASC,
                  t."id" ASC
                `
              : Prisma.raw(`t."departureTime" ASC, t."id" ASC`);

      const ids = await this.prisma.$queryRaw<TripSearchIdRow[]>(Prisma.sql`
        SELECT t."id" AS "id"
        FROM "Trip" t
        WHERE ${whereClause}
        ORDER BY ${sqlOrderBy}
        OFFSET ${skip}
        LIMIT ${limit}
      `);

      if (ids.length === 0) {
        trips = [];
      } else {
        const orderedIds = ids.map((row) => row.id);
        const rows = await this.prisma.trip.findMany({
          where: { id: { in: orderedIds } },
          include: { driver: DRIVER_SELECT },
        });
        const orderMap = new Map(orderedIds.map((id, index) => [id, index]));
        rows.sort(
          (left, right) =>
            (orderMap.get(left.id) ?? 0) - (orderMap.get(right.id) ?? 0),
        );
        trips = rows as TripWithDriver[];
      }
    } else {
      const where: Prisma.TripWhereInput = {
        status: 'ACTIVE',
        availableSeats: { gte: seatsMin },
        departureTime: {
          gte:
            departureTimeRange?.startUtc && departureTimeRange.startUtc > now
              ? departureTimeRange.startUtc
              : now,
          ...(departureTimeRange?.endUtc
            ? { lte: departureTimeRange.endUtc }
            : {}),
        },
      };

      if (view === 'driver') {
        where.driverId = currentUserId!;
      } else if (view === 'passenger') {
        where.driverId = { not: currentUserId! };
      }

      if (typeof query.priceMax === 'number') {
        where.price = { lte: query.priceMax };
      }

      trips = (await this.prisma.trip.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: { driver: DRIVER_SELECT },
      })) as TripWithDriver[];
    }

    let normalizedTrips = this.tripRecurringService.normalizeTrips(
      trips,
    ) as unknown as TripWithDriver[];

    if (view === 'passenger' && currentUserId) {
      normalizedTrips = await this.excludeTripsWithActivePassengerReservations(
        normalizedTrips,
        currentUserId,
      );
    }

    normalizedTrips = await this.applyEffectiveAvailability(
      normalizedTrips,
      seatsMin,
    );

    this.logger.log(
      `Recherche trajets: ${normalizedTrips.length} resultat(s), page=${page}, limit=${limit}`,
    );

    return normalizedTrips;
  }

  private async excludeTripsWithActivePassengerReservations(
    trips: TripWithDriver[],
    passengerId: string,
  ): Promise<TripWithDriver[]> {
    if (trips.length === 0) {
      return trips;
    }

    const now = new Date();
    const activeReservations = await this.prisma.reservation.findMany({
      where: {
        passengerId,
        status: {
          in: ['PENDING', ACCEPTED_PAYMENT_PENDING_STATUS, 'CONFIRMED'],
        },
        OR: [
          { status: { in: ['PENDING', 'CONFIRMED'] } },
          {
            status: { in: [ACCEPTED_PAYMENT_PENDING_STATUS] },
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        ],
      },
      select: {
        tripId: true,
      },
    });

    if (activeReservations.length === 0) {
      return trips;
    }

    const excludedTripIds = new Set(activeReservations.map((row) => row.tripId));
    return trips.filter((trip) => !excludedTripIds.has(trip.id));
  }

  private async applyEffectiveAvailability(
    trips: TripWithDriver[],
    seatsMin: number,
  ): Promise<TripWithDriver[]> {
    if (trips.length === 0) {
      return trips;
    }

    const now = new Date();
    const tripIds = trips.map((trip) => trip.id);

    const consumedRows = await this.prisma.reservation.findMany({
      where: {
        tripId: { in: tripIds },
        OR: [
          { status: 'CONFIRMED' },
          {
            status: { in: [ACCEPTED_PAYMENT_PENDING_STATUS] },
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        ],
      },
      select: {
        tripId: true,
        seatsReserved: true,
      },
    });

    const consumedByTrip = new Map<string, number>();
    for (const row of consumedRows) {
      consumedByTrip.set(
        row.tripId,
        (consumedByTrip.get(row.tripId) ?? 0) + row.seatsReserved,
      );
    }

    const adjustedTrips = trips
      .map((trip) => {
        const capacity =
          typeof trip.totalSeats === 'number'
            ? trip.totalSeats
            : this.resolveLegacyCapacity(
                trip.id,
                trip.availableSeats,
                trip.bookedSeats,
              );

        const consumed = consumedByTrip.get(trip.id) ?? 0;
        const effectiveAvailableSeats = Math.max(capacity - consumed, 0);

        return {
          ...trip,
          availableSeats: effectiveAvailableSeats,
        };
      })
      .filter((trip) => trip.availableSeats >= seatsMin);

    return adjustedTrips;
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

  private async resolveLocationQuery(
    queryValue: string | undefined,
  ): Promise<ResolvedLocationQuery | null> {
    const trimmed = queryValue?.trim();
    if (!trimmed || !looksLikeAddressQuery(trimmed)) {
      return null;
    }

    try {
      const [firstSuggestion] = await this.geocodingService.suggest(trimmed);
      if (!firstSuggestion) return null;

      const radiusKm = looksLikePostalCode(trimmed) ? 12 : 5;
      return {
        ...buildBoundingBox(
          firstSuggestion.latitude,
          firstSuggestion.longitude,
          radiusKm,
        ),
        radiusKm,
      };
    } catch {
      return null;
    }
  }

  private resolveLocationFromCoordinates(
    latitude: number | undefined,
    longitude: number | undefined,
    radiusKm?: number,
  ): ResolvedLocationQuery | null {
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      return null;
    }

    const effectiveRadiusKm =
      typeof radiusKm === 'number' && Number.isFinite(radiusKm) ? radiusKm : 10;

    return {
      ...buildBoundingBox(latitude, longitude, effectiveRadiusKm),
      radiusKm: effectiveRadiusKm,
    };
  }

  private buildTextFilter(
    alias: string,
    labelColumn: 'departureLabel' | 'destinationLabel',
    queryValue: string,
  ): Prisma.Sql {
    return Prisma.sql`
      LOWER(${Prisma.raw(`${alias}."${labelColumn}"`)}) LIKE LOWER(${`%${escapeLikePattern(queryValue)}%`}) ESCAPE '\\'
    `;
  }

  private buildGeoFilter(
    alias: string,
    pointColumn: 'departurePoint' | 'destinationPoint',
    resolvedLocation: ResolvedLocationQuery,
  ): Prisma.Sql {
    const searchPoint = this.buildSearchPointExpression(
      resolvedLocation.latitude,
      resolvedLocation.longitude,
    );

    return Prisma.sql`
      ST_DWithin(
        ${Prisma.raw(`${alias}."${pointColumn}"`)},
        ${searchPoint},
        ${toMeters(resolvedLocation.radiusKm)}
      )
    `;
  }

  private buildSearchPointExpression(
    latitude: number,
    longitude: number,
  ): Prisma.Sql {
    return Prisma.sql`
      ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography
    `;
  }

  private buildDistanceExpression(
    alias: string,
    pointColumn: 'departurePoint' | 'destinationPoint',
    resolvedLocation: ResolvedLocationQuery,
  ): Prisma.Sql {
    const searchPoint = this.buildSearchPointExpression(
      resolvedLocation.latitude,
      resolvedLocation.longitude,
    );

    return Prisma.sql`
      ST_Distance(${Prisma.raw(`${alias}."${pointColumn}"`)}, ${searchPoint})
    `;
  }

  private buildTextOrGeoFilter(
    alias: string,
    labelColumn: 'departureLabel' | 'destinationLabel',
    pointColumn: 'departurePoint' | 'destinationPoint',
    queryValue: string | undefined,
    resolvedLocation: ResolvedLocationQuery | null,
  ): Prisma.Sql {
    const predicates: Prisma.Sql[] = [];

    const trimmedQuery = queryValue?.trim();
    if (trimmedQuery) {
      predicates.push(this.buildTextFilter(alias, labelColumn, trimmedQuery));
    }

    if (resolvedLocation) {
      predicates.push(
        this.buildGeoFilter(
          alias,
          pointColumn,
          resolvedLocation,
        ),
      );
    }

    if (predicates.length === 0) {
      return Prisma.sql`TRUE`;
    }

    return Prisma.sql`(${Prisma.join(predicates, ' OR ')})`;
  }
}
