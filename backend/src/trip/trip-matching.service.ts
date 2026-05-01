import { Injectable } from '@nestjs/common';
import type { SearchTripsDto } from './trip-search.dto';
import type { TripMatchResult, TripWithDriver } from './trip.types';

export type MatchingResolvedLocation = {
  latitude: number;
  longitude: number;
  radiusKm: number;
};

export type UtcDayRange = {
  startUtc: Date;
  endUtc: Date;
};

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function tokenize(value: string): string[] {
  return normalizeText(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2);
}

function computeTextMatchScore(
  queryValue: string | undefined,
  candidate: string,
): number {
  const query = queryValue?.trim();
  if (!query) return 0;

  const normalizedQuery = normalizeText(query);
  const normalizedCandidate = normalizeText(candidate);

  if (normalizedCandidate === normalizedQuery) return 40;
  if (normalizedCandidate.includes(normalizedQuery)) return 34;

  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return 0;

  const candidateTokens = tokenize(candidate);
  const matchedTokens = queryTokens.filter((token) =>
    candidateTokens.some(
      (candidateToken) =>
        candidateToken.includes(token) || token.includes(candidateToken),
    ),
  ).length;

  return Math.round((matchedTokens / queryTokens.length) * 30);
}

function computeDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;

  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeGeoMatchScore(
  resolvedLocation: MatchingResolvedLocation | null,
  latitude: number,
  longitude: number,
): number {
  if (!resolvedLocation) return 0;

  const distanceKm = computeDistanceKm(
    resolvedLocation.latitude,
    resolvedLocation.longitude,
    latitude,
    longitude,
  );

  if (distanceKm > resolvedLocation.radiusKm) return 0;

  const ratio = 1 - distanceKm / resolvedLocation.radiusKm;
  return Math.max(18, Math.round(18 + ratio * 22));
}

function isWithinUtcRange(value: Date, startUtc: Date, endUtc: Date): boolean {
  const ts = value.getTime();
  return ts >= startUtc.getTime() && ts <= endUtc.getTime();
}

/**
 * TripMatchingService
 *
 * Rôle :
 *   Calcule un score de pertinence pour matcher une recherche passager
 *   (ville/date/sièges) avec les trajets candidats. Utilisé par la page
 *   de recherche pour trier les résultats.
 *
 * Critères pris en compte :
 *   - Proximité géographique (haversine) du départ et de la destination.
 *   - Concordance de la fenêtre temporelle demandée (UTC).
 *   - Disponibilité (seatsMin <= availableSeats).
 *
 * Pourquoi côté backend :
 *   - Le calcul de pertinence reste centralisé pour rester cohérent et
 *     éviter de pousser tout le catalogue côté client.
 */
@Injectable()
export class TripMatchingService {
  rankTrips(
    candidateTrips: TripWithDriver[],
    query: Pick<SearchTripsDto, 'from' | 'to' | 'seatsMin'>,
    departureLocation: MatchingResolvedLocation | null,
    destinationLocation: MatchingResolvedLocation | null,
    requestedDayRange: UtcDayRange | null,
  ): TripMatchResult[] {
    const requestedSeats = query.seatsMin ?? 1;

    return candidateTrips
      .map((trip) => {
        const departure = Math.max(
          computeTextMatchScore(query.from, trip.departureLabel),
          computeGeoMatchScore(
            departureLocation,
            trip.departureLat,
            trip.departureLng,
          ),
        );
        const destination = Math.max(
          computeTextMatchScore(query.to, trip.destinationLabel),
          computeGeoMatchScore(
            destinationLocation,
            trip.destinationLat,
            trip.destinationLng,
          ),
        );
        const date =
          requestedDayRange &&
          isWithinUtcRange(
            trip.departureTime,
            requestedDayRange.startUtc,
            requestedDayRange.endUtc,
          )
            ? 15
            : 0;
        const seats =
          trip.availableSeats >= requestedSeats
            ? Math.min(5, 2 + (trip.availableSeats - requestedSeats))
            : 0;
        const matchScore = departure + destination + date + seats;

        return {
          ...trip,
          matchScore,
          matchBreakdown: {
            departure,
            destination,
            date,
            seats,
          },
        };
      })
      .filter((trip) => trip.matchScore > 0)
      .sort((left, right) => {
        if (right.matchScore !== left.matchScore) {
          return right.matchScore - left.matchScore;
        }
        if (left.departureTime.getTime() !== right.departureTime.getTime()) {
          return left.departureTime.getTime() - right.departureTime.getTime();
        }
        return left.price - right.price;
      });
  }
}
