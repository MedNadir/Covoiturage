import type { UiRide } from '../mappers/trip.mapper';
import { getWeekDayFrFromIso } from './date';

export const WEEK_DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

export type WeekDay = (typeof WEEK_DAYS)[number];

export interface DriverRideGroup {
  key: string;
  rides: UiRide[];
  primaryRide: UiRide;
  from: string;
  to: string;
  time: string;
  availableSeats: number;
  totalSeats: number | null;
  price: number;
  activeDays: WeekDay[];
  isRecurring: boolean;
}

const DAY_TO_INDEX: Record<WeekDay, number> = {
  Lun: 0,
  Mar: 1,
  Mer: 2,
  Jeu: 3,
  Ven: 4,
  Sam: 5,
  Dim: 6,
};

const EN_DAY_TO_FR: Record<string, WeekDay> = {
  MON: 'Lun',
  TUE: 'Mar',
  WED: 'Mer',
  THU: 'Jeu',
  FRI: 'Ven',
  SAT: 'Sam',
  SUN: 'Dim',
};

const FR_DAY_SET = new Set<WeekDay>(WEEK_DAYS);

function fromIsoToWeekDay(isoDate: string): WeekDay {
  return getWeekDayFrFromIso(isoDate);
}

function normalizeRecurringDays(ride: UiRide): WeekDay[] {
  const source = Array.isArray(ride.recurringDays) ? ride.recurringDays : [];
  const normalized: WeekDay[] = [];

  for (const entry of source) {
    if (!entry) continue;
    const trimmed = entry.trim();

    if (FR_DAY_SET.has(trimmed as WeekDay)) {
      normalized.push(trimmed as WeekDay);
      continue;
    }

    const upper = trimmed.toUpperCase();
    const mapped = EN_DAY_TO_FR[upper];
    if (mapped) {
      normalized.push(mapped);
    }
  }

  if (normalized.length > 0) {
    return Array.from(new Set(normalized));
  }

  return [fromIsoToWeekDay(ride.departureIso)];
}

function buildGroupingKey(ride: UiRide): string {
  return [
    ride.from.trim().toLowerCase(),
    ride.to.trim().toLowerCase(),
    ride.time.trim(),
    ride.price,
    ride.availableSeats,
    ride.totalSeats,
  ].join('|');
}

function choosePrimaryRide(rides: UiRide[]): UiRide {
  return [...rides].sort((a, b) => {
    const aTs = new Date(a.departureIso).getTime();
    const bTs = new Date(b.departureIso).getTime();
    return aTs - bTs;
  })[0];
}

export function groupDriverRides(rides: UiRide[]): DriverRideGroup[] {
  if (rides.length === 0) return [];

  const grouped = new Map<string, UiRide[]>();

  for (const ride of rides) {
    const key = buildGroupingKey(ride);
    const bucket = grouped.get(key);
    if (bucket) {
      bucket.push(ride);
    } else {
      grouped.set(key, [ride]);
    }
  }

  return Array.from(grouped.entries()).map(([key, groupRides]) => {
    const primaryRide = choosePrimaryRide(groupRides);
    const daySet = new Set<WeekDay>();

    for (const ride of groupRides) {
      for (const day of normalizeRecurringDays(ride)) {
        daySet.add(day);
      }
    }

    const activeDays = Array.from(daySet).sort(
      (a, b) => DAY_TO_INDEX[a] - DAY_TO_INDEX[b],
    );

    return {
      key,
      rides: groupRides,
      primaryRide,
      from: primaryRide.from,
      to: primaryRide.to,
      time: primaryRide.time,
      availableSeats: primaryRide.availableSeats,
      totalSeats: primaryRide.totalSeats,
      price: primaryRide.price,
      activeDays,
      isRecurring: activeDays.length > 1 || groupRides.length > 1,
    };
  });
}

