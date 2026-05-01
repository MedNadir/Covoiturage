import { PaymentStatus, ReservationStatus } from '@prisma/client';

export const PAYMENT_EVENTS = {
  PaymentConfirmed: 'payment.confirmed',
  ReservationConfirmed: 'reservation.confirmed',
  TripUpdated: 'trip.updated',
  PaymentFailed: 'payment.failed',
} as const;

export type PaymentConfirmedEvent = {
  paymentId: string;
  paymentIntentId: string;
  reservationId: string;
  tripId: string;
  payerId: string;
  amount: number;
  currency: string;
};

export type ReservationConfirmedEvent = {
  reservationId: string;
  tripId: string;
  passengerId: string;
  driverId: string;
  seatsReserved: number;
  previousStatus: ReservationStatus;
  emitRealtime: boolean;
};

export type TripUpdatedEvent = {
  tripId: string;
  bookedSeats: number;
  availableSeats: number;
  totalSeats: number | null;
};

export type PaymentFailedEvent = {
  paymentId: string;
  paymentIntentId: string;
  reason: string;
  previousStatus: PaymentStatus;
};
