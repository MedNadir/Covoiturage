import {
  THROTTLER_LIMIT,
  THROTTLER_TTL,
} from '@nestjs/throttler/dist/throttler.constants';
import { TripController } from './trip.controller';

describe('TripController throttling', () => {
  it('applies relaxed limits on frequent read endpoints', () => {
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        TripController.prototype.getDashboard,
      ),
    ).toBe(1_200);
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        TripController.prototype.getMyTrips,
      ),
    ).toBe(1_200);
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        TripController.prototype.getMyTripsHistory,
      ),
    ).toBe(1_200);
    expect(
      Reflect.getMetadata(
        `${THROTTLER_TTL}default`,
        TripController.prototype.getDashboard,
      ),
    ).toBe(60_000);
  });

  it('applies strict limits on sensitive write endpoints', () => {
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        TripController.prototype.createTrip,
      ),
    ).toBe(30);
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        TripController.prototype.updateTrip,
      ),
    ).toBe(30);
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        TripController.prototype.deleteTrip,
      ),
    ).toBe(30);
  });
});