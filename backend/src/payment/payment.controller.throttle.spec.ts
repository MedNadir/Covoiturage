import {
  THROTTLER_LIMIT,
  THROTTLER_SKIP,
  THROTTLER_TTL,
} from '@nestjs/throttler/dist/throttler.constants';
import { PaymentController } from './payment.controller';

describe('PaymentController throttling', () => {
  it('applies strict limits on sensitive POST payment endpoints', () => {
    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        PaymentController.prototype.createIntent,
      ),
    ).toBe(30);
    expect(
      Reflect.getMetadata(
        `${THROTTLER_TTL}default`,
        PaymentController.prototype.createIntent,
      ),
    ).toBe(60_000);

    expect(
      Reflect.getMetadata(
        `${THROTTLER_LIMIT}default`,
        PaymentController.prototype.confirmPayment,
      ),
    ).toBe(30);
  });

  it('keeps Stripe webhook excluded from throttling', () => {
    expect(
      Reflect.getMetadata(
        `${THROTTLER_SKIP}default`,
        PaymentController.prototype.webhook,
      ),
    ).toBe(true);
  });
});