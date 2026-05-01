import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReservationWorkflowResponse } from '../lib/api/reservations.api';
import { ApiError } from '../lib/api/client';
import { paymentApi } from '../lib/api/payment.api';
import { usePaymentFlow } from './usePaymentFlow';

vi.mock('../lib/api/payment.api', () => ({
  paymentApi: {
    createIntent: vi.fn(),
    confirm: vi.fn(),
    getForReservation: vi.fn(),
  },
}));

vi.mock('sonner@2.0.3', () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function buildWorkflow(
  overrides?: Partial<ReservationWorkflowResponse>,
): ReservationWorkflowResponse {
  return {
    reservation: {
      id: 'reservation-1',
      status: 'ACCEPTED',
      paymentStatus: 'UNPAID',
    },
    reservationStatus: 'ACCEPTED',
    paymentStatus: 'UNPAID',
    canPay: true,
    canCancel: true,
    canRetry: false,
    expiresAt: null,
    remainingSeats: 2,
    nextAction: 'PAY',
    errorCode: null,
    message: 'ok',
    displayState: 'payable',
    primaryAction: 'go_to_payment',
    blockedMessage: null,
    ...overrides,
  };
}

describe('usePaymentFlow', () => {
  const createIntentMock = vi.mocked(paymentApi.createIntent);
  const confirmMock = vi.mocked(paymentApi.confirm);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    sessionStorage.clear();

    createIntentMock.mockResolvedValue({
      paymentId: 'payment-1',
      paymentIntentId: 'pi_1',
      clientSecret: 'cs_test',
      status: 'pending',
      amount: 1200,
      currency: 'cad',
    });

    confirmMock.mockResolvedValue({
      payment: {
        id: 'payment-1',
        status: 'succeeded',
      },
      reservation: {
        id: 'reservation-1',
        status: 'CONFIRMED',
      },
    } as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps confirm_success idempotent under rapid double submit', async () => {
    const onNavigateToConfirmation = vi.fn();
    const applyWorkflow = vi.fn();
    const refreshReservationWorkflow = vi
      .fn()
      .mockResolvedValueOnce(buildWorkflow())
      .mockResolvedValueOnce(
        buildWorkflow({
          displayState: 'paid',
          primaryAction: 'view_confirmation',
          paymentStatus: 'PAID',
          reservationStatus: 'PAID',
          reservation: {
            id: 'reservation-1',
            status: 'PAID',
            paymentStatus: 'PAID',
          },
        }),
      );

    const stripe = {
      confirmCardPayment: vi.fn().mockResolvedValue({
        paymentIntent: {
          id: 'pi_1',
          status: 'succeeded',
          client_secret: 'cs_test',
        },
      }),
    } as any;

    const { result } = renderHook(() =>
      usePaymentFlow({
        stripe,
        elements: {} as any,
        stripeReady: true,
        cardElement: {} as any,
        cardholderName: 'Jane Doe',
        reservationWorkflow: buildWorkflow(),
        reservation: {
          id: 'reservation-1',
          status: 'ACCEPTED',
          paymentStatus: 'UNPAID',
        },
        reservationIdHint: null,
        recoveryClientSecret: null,
        recoveryPaymentId: null,
        applyWorkflow,
        refreshReservationWorkflow,
        syncPaymentRecoveryForReservation: vi.fn().mockResolvedValue(null),
        setRecoveryClientSecret: vi.fn(),
        onNavigateToConfirmation,
      }),
    );

    await act(async () => {
      const first = result.current.handlePayment();
      const second = result.current.handlePayment();

      await vi.advanceTimersByTimeAsync(8_000);
      await Promise.all([first, second]);
    });

    expect(createIntentMock).toHaveBeenCalledTimes(1);
    expect(confirmMock).toHaveBeenCalledTimes(1);
    expect(onNavigateToConfirmation).toHaveBeenCalledTimes(1);
    expect(stripe.confirmCardPayment).toHaveBeenCalledTimes(1);
  });

  it('does NOT reset idempotency key on network/timeout errors', async () => {
    const refreshReservationWorkflow = vi.fn().mockResolvedValue(buildWorkflow());
    const applyWorkflow = vi.fn();

    // Premier essai : createIntent throw une erreur "reseau" sans ApiError.
    createIntentMock.mockRejectedValueOnce(new Error('network down'));

    const stripe = {
      confirmCardPayment: vi.fn(),
    } as any;

    const { result } = renderHook(() =>
      usePaymentFlow({
        stripe,
        elements: {} as any,
        stripeReady: true,
        cardElement: {} as any,
        cardholderName: 'Jane Doe',
        reservationWorkflow: buildWorkflow(),
        reservation: {
          id: 'reservation-1',
          status: 'ACCEPTED',
          paymentStatus: 'UNPAID',
        },
        reservationIdHint: null,
        recoveryClientSecret: null,
        recoveryPaymentId: null,
        applyWorkflow,
        refreshReservationWorkflow,
        syncPaymentRecoveryForReservation: vi.fn().mockResolvedValue(null),
        setRecoveryClientSecret: vi.fn(),
        onNavigateToConfirmation: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.handlePayment();
      await vi.advanceTimersByTimeAsync(2_000);
    });

    // La cle doit rester en sessionStorage : pas de reset sur erreur reseau.
    const storedKey = sessionStorage.getItem('payment-idem:reservation-1');
    expect(storedKey).toBeTruthy();

    // Capture la cle envoyee au 1er createIntent.
    const firstCallKey = createIntentMock.mock.calls[0]![1]?.idempotencyKey;
    expect(firstCallKey).toBe(storedKey);
  });

  it('does NOT reset idempotency key on 5xx server errors', async () => {
    const refreshReservationWorkflow = vi.fn().mockResolvedValue(buildWorkflow());
    createIntentMock.mockRejectedValueOnce(
      new ApiError(503, 'Service Unavailable', 'INTERNAL_ERROR'),
    );

    const stripe = { confirmCardPayment: vi.fn() } as any;

    const { result } = renderHook(() =>
      usePaymentFlow({
        stripe,
        elements: {} as any,
        stripeReady: true,
        cardElement: {} as any,
        cardholderName: 'Jane Doe',
        reservationWorkflow: buildWorkflow(),
        reservation: {
          id: 'reservation-1',
          status: 'ACCEPTED',
          paymentStatus: 'UNPAID',
        },
        reservationIdHint: null,
        recoveryClientSecret: null,
        recoveryPaymentId: null,
        applyWorkflow: vi.fn(),
        refreshReservationWorkflow,
        syncPaymentRecoveryForReservation: vi.fn().mockResolvedValue(null),
        setRecoveryClientSecret: vi.fn(),
        onNavigateToConfirmation: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.handlePayment();
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(sessionStorage.getItem('payment-idem:reservation-1')).toBeTruthy();
  });

  it('DOES reset idempotency key on terminal business error (RESERVATION_EXPIRED)', async () => {
    const refreshReservationWorkflow = vi.fn().mockResolvedValue(buildWorkflow());
    createIntentMock.mockRejectedValueOnce(
      new ApiError(409, 'Reservation expired', 'RESERVATION_EXPIRED'),
    );

    const stripe = { confirmCardPayment: vi.fn() } as any;

    const { result } = renderHook(() =>
      usePaymentFlow({
        stripe,
        elements: {} as any,
        stripeReady: true,
        cardElement: {} as any,
        cardholderName: 'Jane Doe',
        reservationWorkflow: buildWorkflow(),
        reservation: {
          id: 'reservation-1',
          status: 'ACCEPTED',
          paymentStatus: 'UNPAID',
        },
        reservationIdHint: null,
        recoveryClientSecret: null,
        recoveryPaymentId: null,
        applyWorkflow: vi.fn(),
        refreshReservationWorkflow,
        syncPaymentRecoveryForReservation: vi.fn().mockResolvedValue(null),
        setRecoveryClientSecret: vi.fn(),
        onNavigateToConfirmation: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.handlePayment();
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(sessionStorage.getItem('payment-idem:reservation-1')).toBeNull();
  });
});
