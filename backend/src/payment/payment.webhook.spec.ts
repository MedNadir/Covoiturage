import { NotFoundException } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { PaymentService } from './payment.service';
import { PaymentIntentSucceededStrategy } from './webhook/strategies/payment-intent-succeeded.strategy';

describe('PaymentIntentSucceededStrategy', () => {
  let strategy: PaymentIntentSucceededStrategy;
  let prisma: {
    payment: {
      findUnique: jest.Mock;
    };
  };
  let logger: { logHttp: jest.Mock };
  let statusSync: { syncFromIntent: jest.Mock };
  let paymentService: { ensureReservationForPayment: jest.Mock };

  beforeEach(() => {
    prisma = {
      payment: {
        findUnique: jest.fn(),
      },
    };
    logger = { logHttp: jest.fn() };
    statusSync = { syncFromIntent: jest.fn().mockResolvedValue(undefined) };
    paymentService = {
      ensureReservationForPayment: jest.fn(),
    };

    strategy = new PaymentIntentSucceededStrategy(
      prisma as any,
      logger as any,
      statusSync as any,
      paymentService as unknown as PaymentService,
    );
  });

  it('throws when payment intent is unknown', async () => {
    prisma.payment.findUnique.mockResolvedValueOnce(null);

    await expect(
      strategy.handle({
        type: 'payment_intent.succeeded',
        created: 1_710_000_001,
        data: { object: { id: 'pi_unknown_1' } },
      } as any),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns no-op when sync does not move payment to succeeded', async () => {
    prisma.payment.findUnique
      .mockResolvedValueOnce({
        id: 'pay_1',
        paymentIntentId: 'pi_1',
        status: PaymentStatus.pending,
      })
      .mockResolvedValueOnce({
        id: 'pay_1',
        paymentIntentId: 'pi_1',
        status: PaymentStatus.pending,
      });

    const result = await strategy.handle({
      type: 'payment_intent.succeeded',
      created: 1_710_000_002,
      data: { object: { id: 'pi_1', status: 'succeeded' } },
    } as any);

    expect(result).toEqual({ noOp: true, reason: 'payment_status=pending' });
    expect(paymentService.ensureReservationForPayment).not.toHaveBeenCalled();
  });

  it('finalizes via PaymentService facade when payment is succeeded', async () => {
    prisma.payment.findUnique
      .mockResolvedValueOnce({
        id: 'pay_2',
        paymentIntentId: 'pi_2',
        status: PaymentStatus.pending,
      })
      .mockResolvedValueOnce({
        id: 'pay_2',
        paymentIntentId: 'pi_2',
        status: PaymentStatus.succeeded,
      });
    paymentService.ensureReservationForPayment.mockResolvedValue(undefined);

    const result = await strategy.handle({
      type: 'payment_intent.succeeded',
      created: 1_710_000_003,
      data: { object: { id: 'pi_2', status: 'succeeded' } },
    } as any);

    expect(paymentService.ensureReservationForPayment).toHaveBeenCalledWith(
      'pay_2',
      { emitRealtime: true },
    );
    expect(result).toEqual({ noOp: false });
  });

  it('keeps succeeded strategy non-branching when facade resolves', async () => {
    prisma.payment.findUnique
      .mockResolvedValueOnce({
        id: 'pay_3',
        paymentIntentId: 'pi_3',
        status: PaymentStatus.pending,
      })
      .mockResolvedValueOnce({
        id: 'pay_3',
        paymentIntentId: 'pi_3',
        status: PaymentStatus.succeeded,
      });
    paymentService.ensureReservationForPayment.mockResolvedValue(undefined);

    const result = await strategy.handle({
      type: 'payment_intent.succeeded',
      created: 1_710_000_004,
      data: { object: { id: 'pi_3', status: 'succeeded' } },
    } as any);

    expect(result).toEqual({ noOp: false });
  });
});
