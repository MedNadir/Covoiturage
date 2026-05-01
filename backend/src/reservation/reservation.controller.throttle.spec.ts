import {
  THROTTLER_LIMIT,
  THROTTLER_TTL,
} from '@nestjs/throttler/dist/throttler.constants';
import { ReservationController } from './reservation.controller';

describe('ReservationController throttling', () => {
  it('applies relaxed limits on frequent read endpoints', () => {
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        ReservationController.prototype.getMyReservationForTrip,
      ),
    ).toBe(1_200);
    expect(
      Reflect.getMetadata(
        `${THROTTLER_TTL}default`,
        ReservationController.prototype.getMyReservationForTrip,
      ),
    ).toBe(60_000);

    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        ReservationController.prototype.listForPassenger,
      ),
    ).toBe(1_200);

    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        ReservationController.prototype.listPendingForDriver,
      ),
    ).toBe(1_200);
  });

  it('applies strict limits on sensitive write endpoints', () => {
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        ReservationController.prototype.createOrReuseForTrip,
      ),
    ).toBe(40);
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        ReservationController.prototype.accept,
      ),
    ).toBe(40);
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        ReservationController.prototype.reject,
      ),
    ).toBe(40);
  });
});
