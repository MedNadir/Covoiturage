import { PaymentStatus, Reservation, ReservationStatus, User } from '@prisma/client';
import { TripWithDriver } from '../trip/trip.types';
import type { AppErrorCodeValue } from '../common/errors/app-error-codes';

export const RESERVATION_TX_MAX_RETRY = 3;
export const ACCEPTED_PAYMENT_TTL_MS = 10 * 60 * 1000;
export const RESERVATION_EXPIRY_SWEEP_INTERVAL_MS = 15_000;

export const ACCEPTED_PAYMENT_PENDING_STATUS =
  ReservationStatus.ACCEPTED_PAYMENT_PENDING;

export const ACCEPTED_PENDING_STATUSES: ReservationStatus[] = [
  ACCEPTED_PAYMENT_PENDING_STATUS,
  // Compat legacy: certaines bases peuvent encore contenir ACCEPTED.
  // On le traite comme "accepted pending payment" pour l'expiration.
  ReservationStatus.ACCEPTED,
];

export const IN_FLIGHT_PAYMENT_STATUSES: PaymentStatus[] = [
  PaymentStatus.pending,
  PaymentStatus.processing,
  PaymentStatus.requires_action,
];

export type CreateReservationOptions = {
  idempotencyKey?: string;
};

export type ReservationWithPayment = Reservation & {
  payment: { status: PaymentStatus } | null;
};

export type UpsertReservationAction = 'CREATED' | 'REOPENED' | 'REUSED';

export type UpsertReservationResult = {
  reservation: ReservationWithPayment;
  action: UpsertReservationAction;
};

export type ReservationWithPassengerAndTrip = Reservation & {
  passenger: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
  };
  trip: TripWithDriver;
};

export type PassengerPayableReservation = Reservation & {
  passenger: Pick<User, 'id' | 'firstName' | 'lastName' | 'email'>;
  trip: TripWithDriver;
  payment: { status: PaymentStatus } | null;
};

export type ReservationWorkflowStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'PAID';

export type ReservationPaymentStatus =
  | 'UNPAID'
  | 'PAID'
  | 'REQUIRES_ACTION'
  | 'PROCESSING'
  | 'FAILED'
  | 'CANCELLED'
  | 'NOT_APPLICABLE';

export type BookingWorkflowNextAction = 'PAY' | 'WAIT' | 'NONE';

export type ReservationDisplayState =
  | 'idle'
  | 'pending'
  | 'accepted'
  | 'payable'
  | 'requires_action'
  | 'processing'
  | 'paid'
  | 'expired'
  | 'declined'
  | 'cancelled';

export type ReservationPrimaryAction =
  | 'none'
  | 'create_reservation'
  | 'go_to_payment'
  | 'continue_payment'
  | 'verify_payment'
  | 'retry_payment'
  | 'view_confirmation';

export type PassengerReservationWithTripAndPayment = Reservation & {
  passenger: Pick<User, 'id' | 'firstName' | 'lastName' | 'email'>;
  trip: TripWithDriver;
  payment: { status: PaymentStatus } | null;
  displayState: ReservationDisplayState;
};

export type DriverReservationWithPassengerTripAndPayment = Reservation & {
  passenger: Pick<User, 'id' | 'firstName' | 'lastName' | 'email'>;
  trip: TripWithDriver;
  payment: { status: PaymentStatus } | null;
};

export type BookingWorkflowDto = {
  reservation: {
    id: string;
    status: ReservationWorkflowStatus;
    paymentStatus: ReservationPaymentStatus;
  } | null;
  reservationStatus: ReservationWorkflowStatus | 'NONE';
  paymentStatus: ReservationPaymentStatus;
  canPay: boolean;
  canCancel: boolean;
  canRetry: boolean;
  expiresAt: string | null;
  remainingSeats: number;
  nextAction: BookingWorkflowNextAction;
  errorCode: AppErrorCodeValue | null;
  message: string;
  displayState: ReservationDisplayState;
  primaryAction: ReservationPrimaryAction;
  blockedMessage: string | null;
};

export type ReservationWorkflowResponse = BookingWorkflowDto;
