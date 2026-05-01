import { BadRequestException, Injectable } from '@nestjs/common';
import { Trip } from '@prisma/client';
import { randomUUID } from 'crypto';
import { CreateTripDto } from './create-trip.dto';
import { MAX_TRIP_BATCH, MIN_DEPARTURE_LEAD_MINUTES } from './trip.constants';
import type { DriverInfo } from './trip.types';

type RecurringMetadata = {
  isRecurring: boolean;
  groupId: string | null;
  recurringDays: string | null;
};

/**
 * TripRecurringService
 *
 * Rôle :
 *   Permet à un conducteur de publier plusieurs trajets en une fois,
 *   soit par dates ponctuelles, soit par répétition hebdomadaire
 *   (ex. tous les lundis et mercredis pendant 4 semaines).
 *   Les trajets générés partagent un `groupId` pour pouvoir être
 *   modifiés ou supprimés ensemble depuis le dashboard.
 *
 * Validations clés :
 *   - Toutes les dates doivent être strictement dans le futur.
 *   - Le nombre d'occurrences est borné (anti-spam).
 *   - Les jours de la semaine sont normalisés (LUN, MAR, …).
 */
@Injectable()
export class TripRecurringService {
  // Valide et normalise une selection de dates ponctuelles (pas une repetition hebdomadaire).
  normalizeDepartureTimes(dto: CreateTripDto): Date[] {
    const isoValues = dto.departureTimes?.length
      ? dto.departureTimes
      : dto.departureTime
        ? [dto.departureTime]
        : [];

    if (!isoValues.length) {
      throw new BadRequestException(
        'Au moins une date/heure de depart est requise',
      );
    }

    if (isoValues.length > MAX_TRIP_BATCH) {
      throw new BadRequestException(
        `Maximum ${MAX_TRIP_BATCH} departs par requete`,
      );
    }

    const minTimestamp = Date.now() + MIN_DEPARTURE_LEAD_MINUTES * 60 * 1000;
    const unique = new Map<number, Date>();

    for (const iso of isoValues) {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) {
        throw new BadRequestException(`Date invalide: ${iso}`);
      }
      if (date.getTime() < minTimestamp) {
        throw new BadRequestException(
          `Les trajets doivent etre planifies au moins ${MIN_DEPARTURE_LEAD_MINUTES} minutes a l'avance`,
        );
      }
      unique.set(date.getTime(), date);
    }

    return [...unique.values()].sort((a, b) => a.getTime() - b.getTime());
  }

  // Metadonnees de regroupement pour une creation multi-jours en une seule action.
  buildRecurringMetadata(
    dto: CreateTripDto,
    departureTimes: Date[],
  ): RecurringMetadata {
    const isRecurring =
      departureTimes.length > 1 && (dto.departureTimes?.length ?? 0) > 0;

    return {
      isRecurring,
      groupId: isRecurring ? randomUUID() : null,
      recurringDays:
        isRecurring && dto.recurringDays?.length
          ? JSON.stringify(dto.recurringDays)
          : null,
    };
  }

  normalizeTrip<T extends Trip>(
    trip: T & { driver?: DriverInfo },
  ): T & { recurringDays: string[] | null } {
    return {
      ...trip,
      recurringDays: this.safeParseRecurringDays(trip.recurringDays),
    };
  }

  normalizeTrips<T extends Trip>(
    trips: (T & { driver?: DriverInfo })[],
  ): (T & { recurringDays: string[] | null })[] {
    return trips.map((trip) => ({
      ...trip,
      recurringDays: this.safeParseRecurringDays(trip.recurringDays),
    }));
  }

  private safeParseRecurringDays(value: string | null): string[] | null {
    if (!value) return null;
    try {
      const parsed = JSON.parse(value);
      if (!Array.isArray(parsed)) return null;
      return parsed.filter(
        (entry): entry is string => typeof entry === 'string',
      );
    } catch {
      return null;
    }
  }
}
