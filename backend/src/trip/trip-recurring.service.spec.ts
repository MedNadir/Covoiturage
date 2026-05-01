import { BadRequestException } from '@nestjs/common';
import { TripRecurringService } from './trip-recurring.service';

describe('TripRecurringService', () => {
  const service = new TripRecurringService();

  it('normalise et trie des dates uniques', () => {
    const now = Date.now();
    const d1 = new Date(now + 60 * 60 * 1000).toISOString();
    const d2 = new Date(now + 2 * 60 * 60 * 1000).toISOString();

    const normalized = service.normalizeDepartureTimes({
      departureLabel: 'A',
      departureLat: 1,
      departureLng: 1,
      destinationLabel: 'B',
      destinationLat: 2,
      destinationLng: 2,
      availableSeats: 2,
      departureTimes: [d2, d1, d1],
    });

    expect(normalized).toHaveLength(2);
    expect(normalized[0].getTime()).toBeLessThan(normalized[1].getTime());
  });

  it('rejette une date invalide', () => {
    expect(() =>
      service.normalizeDepartureTimes({
        departureLabel: 'A',
        departureLat: 1,
        departureLng: 1,
        destinationLabel: 'B',
        destinationLat: 2,
        destinationLng: 2,
        availableSeats: 2,
        departureTimes: ['invalid-date'],
      }),
    ).toThrow(BadRequestException);
  });

  it('construit les metadonnees de recurrence pour un lot multi-dates', () => {
    const now = Date.now();
    const departureTimes = [
      new Date(now + 60 * 60 * 1000),
      new Date(now + 2 * 60 * 60 * 1000),
    ];

    const metadata = service.buildRecurringMetadata(
      {
        departureLabel: 'A',
        departureLat: 1,
        departureLng: 1,
        destinationLabel: 'B',
        destinationLat: 2,
        destinationLng: 2,
        availableSeats: 2,
        departureTimes: departureTimes.map((d) => d.toISOString()),
        recurringDays: ['Lun', 'Mer'],
      },
      departureTimes,
    );

    expect(metadata.isRecurring).toBe(true);
    expect(metadata.groupId).toBeTruthy();
    expect(metadata.recurringDays).toBe(JSON.stringify(['Lun', 'Mer']));
  });
});
