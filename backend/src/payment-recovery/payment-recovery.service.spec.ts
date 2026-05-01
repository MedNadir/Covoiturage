import { PaymentRecoveryService } from './payment-recovery.service';

describe('PaymentRecoveryService', () => {
  const cancelIntentQueue = {
    add: jest.fn(),
  };

  const confirmationRetryQueue = {
    add: jest.fn(),
  };

  let service: PaymentRecoveryService;

  beforeEach(() => {
    cancelIntentQueue.add.mockReset();
    confirmationRetryQueue.add.mockReset();
    service = new PaymentRecoveryService(
      cancelIntentQueue as any,
      confirmationRetryQueue as any,
    );
  });

  it('enqueues retry job with stripeEventId-scoped jobId', async () => {
    await service.enqueuePaymentConfirmationRetry({
      paymentId: 'pay_123',
      paymentIntentId: 'pi_123',
      stripeEventId: 'evt_abc',
      stripeEventType: 'payment_intent.succeeded',
      trigger: 'stripe_webhook_failed_retryable',
      reason: 'webhook_succeeded_retryable_failure',
    });

    expect(confirmationRetryQueue.add).toHaveBeenCalledWith(
      'confirm-payment',
      expect.objectContaining({
        paymentId: 'pay_123',
        paymentIntentId: 'pi_123',
        stripeEventId: 'evt_abc',
      }),
      expect.objectContaining({
        jobId: 'confirm-payment:pay_123:evt_abc',
      }),
    );
  });

  it('generates distinct jobIds for same paymentId when stripeEventId differs', async () => {
    await service.enqueuePaymentConfirmationRetry({
      paymentId: 'pay_same',
      paymentIntentId: 'pi_same',
      stripeEventId: 'evt_1',
      stripeEventType: 'payment_intent.succeeded',
      trigger: 'stripe_webhook_failed_retryable',
    });

    await service.enqueuePaymentConfirmationRetry({
      paymentId: 'pay_same',
      paymentIntentId: 'pi_same',
      stripeEventId: 'evt_2',
      stripeEventType: 'payment_intent.succeeded',
      trigger: 'stripe_webhook_failed_retryable',
    });

    const firstJobOptions = confirmationRetryQueue.add.mock.calls[0][2];
    const secondJobOptions = confirmationRetryQueue.add.mock.calls[1][2];

    expect(firstJobOptions.jobId).toBe('confirm-payment:pay_same:evt_1');
    expect(secondJobOptions.jobId).toBe('confirm-payment:pay_same:evt_2');
    expect(firstJobOptions.jobId).not.toBe(secondJobOptions.jobId);
  });

  it('falls back to scan-scoped jobId when no stripeEventId is provided', async () => {
    await service.enqueuePaymentConfirmationRetry({
      paymentId: 'pay_scan',
      paymentIntentId: 'pi_scan',
      trigger: 'repair_scan',
    });

    expect(confirmationRetryQueue.add).toHaveBeenCalledWith(
      'confirm-payment',
      expect.objectContaining({
        paymentId: 'pay_scan',
        paymentIntentId: 'pi_scan',
      }),
      expect.objectContaining({
        jobId: 'confirm-payment:pay_scan:scan',
      }),
    );
  });
});
