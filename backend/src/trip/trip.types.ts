import { Trip } from '@prisma/client';

export type DriverInfo = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
};

export type TripWithDriver = Trip & { driver: DriverInfo };

export type TripMatchResult = TripWithDriver & {
  matchScore: number;
  matchBreakdown: {
    departure: number;
    destination: number;
    date: number;
    seats: number;
  };
};

export type ResolvedLocationQuery = {
  latitude: number;
  longitude: number;
  radiusKm: number;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
};

export type UtcDayRange = {
  startUtc: Date;
  endUtc: Date;
};

export type TripSearchContext = {
  from?: string;
  to?: string;
  departureLocation: ResolvedLocationQuery | null;
  destinationLocation: ResolvedLocationQuery | null;
  dayRange: UtcDayRange | null;
};
