import { TripMatchingService } from './trip-matching.service';
import type { TripWithDriver } from './trip.types';

function makeTrip(overrides: Partial<TripWithDriver>): TripWithDriver {
  return {
    id: 'trip-1',
    departureLabel: 'Orleans',
    departureLat: 45.5,
    departureLng: -75.4,
    destinationLabel: 'College La Cite',
    destinationLat: 45.42,
    destinationLng: -75.62,
    routeGeometry: {},
    departureTime: new Date('2030-05-10T08:00:00.000Z'),
    availableSeats: 3,
    totalSeats: 3,
    bookedSeats: 0,
    price: 10,
    status: 'ACTIVE',
    driverId: 'driver-1',
    isRecurring: false,
    recurringDays: null,
    groupId: null,
    createdAt: new Date('2030-01-01T00:00:00.000Z'),
    updatedAt: new Date('2030-01-01T00:00:00.000Z'),
    driver: {
      id: 'driver-1',
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
    },
    ...overrides,
  };
}

describe('TripMatchingService', () => {
  const service = new TripMatchingService();

  it('classe les trajets par score puis heure puis prix', () => {
    const t1 = makeTrip({
      id: 't1',
      departureLabel: 'Orleans',
      destinationLabel: 'College La Cite',
      departureTime: new Date('2030-05-10T08:30:00.000Z'),
      price: 9,
    });

    const t2 = makeTrip({
      id: 't2',
      departureLabel: 'Orleans',
      destinationLabel: 'College La Cite',
      departureTime: new Date('2030-05-10T08:00:00.000Z'),
      price: 12,
    });

    const t3 = makeTrip({
      id: 't3',
      departureLabel: 'Gatineau',
      destinationLabel: 'Downtown',
      departureLat: 45.48,
      departureLng: -75.7,
      destinationLat: 45.41,
      destinationLng: -75.69,
      departureTime: new Date('2030-05-10T09:00:00.000Z'),
      availableSeats: 1,
      totalSeats: 1,
      price: 7,
    });

    const ranked = service.rankTrips(
      [t1, t2, t3],
      { from: 'Orleans', to: 'La Cite', seatsMin: 2 },
      null,
      null,
      {
        startUtc: new Date('2030-05-10T00:00:00.000Z'),
        endUtc: new Date('2030-05-10T23:59:59.999Z'),
      },
    );

    expect(ranked).toHaveLength(3);
    expect(ranked[0].id).toBe('t2');
    expect(ranked[1].id).toBe('t1');
    expect(ranked[2].id).toBe('t3');
    expect(ranked[0].matchScore).toBeGreaterThan(0);
    expect(ranked[0].matchBreakdown.departure).toBeGreaterThanOrEqual(34);
    expect(ranked[0].matchBreakdown.destination).toBeGreaterThanOrEqual(30);
  });

  it('exclut les trajets a score nul', () => {
    const unrelated = makeTrip({
      id: 'u1',
      departureLabel: 'Montreal',
      destinationLabel: 'Quebec',
      departureLat: 45.5017,
      departureLng: -73.5673,
      destinationLat: 46.8139,
      destinationLng: -71.208,
      availableSeats: 1,
      totalSeats: 1,
    });

    const ranked = service.rankTrips(
      [unrelated],
      { from: 'Orleans', to: 'La Cite', seatsMin: 2 },
      null,
      null,
      null,
    );

    expect(ranked).toHaveLength(0);
  });
});
