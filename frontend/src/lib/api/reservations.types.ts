import type { ReservationDisplayState } from './reservations.display-state';

export type {
  ReservationDisplayState,
  ReservationPrimaryAction,
} from './reservations.display-state';

export type ReservationStatus =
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

export type ReservationNextAction = 'PAY' | 'WAIT' | 'NONE';

export type PaymentStatusValue =
  | 'pending'
  | 'processing'
  | 'requires_action'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export interface RemainingSeatsResponse {
  remainingSeats: number;
}

export interface DriverPendingReservation {
  id: string;
  status: string;
  seatsReserved: number;
  createdAt: string;
  message?: string;
  passenger: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
  };
  trip: {
    id: string;
    departureLabel: string;
    departureLat: number;
    departureLng: number;
    destinationLabel: string;
    destinationLat: number;
    destinationLng: number;
    departureTime: string;
    availableSeats: number;
    price: number;
    isRecurring: boolean;
    recurringDays?: string;
  };
}

export interface CreateReservationPayload {
  tripId?: string;
  seats: number;
}

export interface ReservationWorkflowResponse {
  reservation: {
    id: string;
    status: ReservationStatus;
    paymentStatus: ReservationPaymentStatus;
  } | null;
  reservationStatus: ReservationStatus | 'NONE';
  paymentStatus: ReservationPaymentStatus;
  canPay: boolean;
  canCancel: boolean;
  canRetry: boolean;
  expiresAt: string | null;
  remainingSeats: number;
  nextAction: ReservationNextAction;
  errorCode: string | null;
  message: string;
  displayState: ReservationDisplayState;
  primaryAction: ReservationPrimaryAction;
  blockedMessage: string | null;
}

export type ReservationWorkflowResponseRaw = ReservationWorkflowResponse;

export type PassengerReservationRecordRaw = Omit<
  PassengerReservationRecord,
  'displayState'
> & {
  displayState: ReservationDisplayState;
};

export interface IdempotentRequestOptions {
  idempotencyKey?: string;
}

export interface CancelReservationResponse {
  id: string;
  updatedAt: string;
}

export interface AcceptReservationResponse {
  id: string;
  status: 'ACCEPTED';
  updatedAt: string;
}

export interface RejectReservationResponse {
  id: string;
  status: 'REJECTED';
  updatedAt: string;
}

export interface ReservationByIdResponse {
  id: string;
  status:
    | 'PENDING'
    | 'ACCEPTED'
    | 'REJECTED'
    | 'CONFIRMED'
    | 'CANCELLED'
    | 'EXPIRED';
  expiresAt: string | null;
}

export interface PassengerPayableReservation {
  id: string;
  status: 'ACCEPTED';
  seatsReserved: number;
  expiresAt?: string | null;
  createdAt: string;
  payment: {
    status: PaymentStatusValue;
  } | null;
  trip: {
    id: string;
    departureLabel: string;
    departureLat: number;
    departureLng: number;
    destinationLabel: string;
    destinationLat: number;
    destinationLng: number;
    departureTime: string;
    availableSeats: number;
    price: number;
    isRecurring: boolean;
    recurringDays?: string | null;
    driver: {
      id: string;
      firstName: string | null;
      lastName: string | null;
      email: string;
    };
  };
}

export interface PassengerReservationRecord {
  id: string;
  status:
    | 'PENDING'
    | 'ACCEPTED'
    | 'CONFIRMED'
    | 'REJECTED'
    | 'EXPIRED'
    | 'CANCELLED';
  seatsReserved: number;
  expiresAt: string | null;
  createdAt: string;
  payment: {
    status: PaymentStatusValue;
  } | null;
  trip: PassengerPayableReservation['trip'];
  displayState: ReservationDisplayState;
}

export interface DriverReservationRecord {
  id: string;
  status:
    | 'PENDING'
    | 'ACCEPTED'
    | 'CONFIRMED'
    | 'REJECTED'
    | 'EXPIRED'
    | 'CANCELLED';
  seatsReserved: number;
  expiresAt: string | null;
  createdAt: string;
  payment: {
    status: PaymentStatusValue;
  } | null;
  passenger: DriverPendingReservation['passenger'];
  trip: DriverPendingReservation['trip'] & {
    driver: {
      id: string;
      firstName: string | null;
      lastName: string | null;
      email: string;
    };
  };
}

export function resolveWorkflowReadModel(
  workflow: ReservationWorkflowResponseRaw,
): ReservationWorkflowResponse {
  if (
    !workflow.displayState ||
    !workflow.primaryAction ||
    typeof workflow.blockedMessage === 'undefined'
  ) {
    throw new Error(
      'Contract violation: reservation workflow fields are missing',
    );
  }
  return workflow;
}

export function resolvePassengerReservationReadModel(
  reservation: PassengerReservationRecordRaw,
): PassengerReservationRecord {
  if (!reservation.displayState) {
    throw new Error(
      'Contract violation: passenger reservation displayState is missing',
    );
  }
  return {
    ...reservation,
    displayState: reservation.displayState,
  };
}

