import { describe, expect, it } from 'vitest';
import type { UiRide } from '../mappers/trip.mapper';
import { groupDriverRides } from './group-driver-rides';

function makeRide(overrides: Partial<UiRide>): UiRide {
  return {
    id: overrides.id ?? 'ride-1',
    driverId: overrides.driverId ?? 'driver-1',
    driverName: overrides.driverName ?? 'Alice Doe',
    driverImage: overrides.driverImage ?? 'img',
    driverRating: overrides.driverRating ?? 4.9,
    from: overrides.from ?? 'Orleans',
    to: overrides.to ?? 'La Cite',
    date: overrides.date ?? 'mer. 01 avr.',
    time: overrides.time ?? '08:30',
    availableSeats: overrides.availableSeats ?? 2,
    totalSeats: overrides.totalSeats ?? 3,
    price: overrides.price ?? 12,
    departureLat: overrides.departureLat ?? 45.45,
    departureLng: overrides.departureLng ?? -75.61,
    destinationLat: overrides.destinationLat ?? 45.42,
    destinationLng: overrides.destinationLng ?? -75.67,
    status: overrides.status ?? 'ACTIVE',
    departureIso: overrides.departureIso ?? '2026-04-01T08:30:00.000Z',
    isRecurring: overrides.isRecurring,
    recurringDays: overrides.recurringDays ?? null,
    matchScore: overrides.matchScore,
  };
}

describe('groupDriverRides', () => {
  it('regroupe les occurrences equivalentes, ordonne les jours actifs et choisit la ride la plus proche', () => {
    const rides = [
      makeRide({
        id: 'r2',
        departureIso: '2026-04-03T08:30:00.000Z',
        recurringDays: ['WED', 'FRI', 'Mer'],
      }),
      makeRide({
        id: 'r1',
        departureIso: '2026-04-01T08:30:00.000Z',
        recurringDays: ['Lun', 'Mer', 'MON'],
      }),
    ];

    const groups = groupDriverRides(rides);

    expect(groups).toHaveLength(1);
    expect(groups[0].primaryRide.id).toBe('r1');
    expect(groups[0].activeDays).toEqual(['Lun', 'Mer', 'Ven']);
    expect(groups[0].isRecurring).toBe(true);
    expect(groups[0].rides).toHaveLength(2);
  });

  it('utilise le jour derive de departureIso quand recurringDays est absent', () => {
    const rides = [
      makeRide({
        id: 'only',
        departureIso: '2026-04-05T10:00:00.000Z',
        recurringDays: null,
      }),
    ];

    const groups = groupDriverRides(rides);

    expect(groups).toHaveLength(1);
    expect(groups[0].activeDays).toEqual(['Dim']);
    expect(groups[0].isRecurring).toBe(false);
  });

  it('separe les groupes quand un champ de cle de regroupement differe', () => {
    const rides = [
      makeRide({ id: 'a', price: 10 }),
      makeRide({ id: 'b', price: 18 }),
    ];

    const groups = groupDriverRides(rides);

    expect(groups).toHaveLength(2);
    expect(groups.map((g) => g.price).sort((a, b) => a - b)).toEqual([10, 18]);
  });
});

