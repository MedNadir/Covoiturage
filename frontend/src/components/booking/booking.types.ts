import type { ReservationDisplayState } from '../../lib/api/reservations.display-state';

export type BookingRide = {
  id: string;
  from: string;
  to: string;
  date: string;
  time: string;
  price: number;
  availableSeats: number;
  driverImage: string;
  driverName: string;
  driverRating: number | string;
  reservationId?: string;
  reservationDisplayState?: ReservationDisplayState;
};

export type BookingStep =
  | 'summary'
  | 'payment-method'
  | 'payment-form'
  | 'confirmation';

export type BookingPaymentMethod = 'card' | 'apple-pay' | 'google-pay' | 'wallet';

export type BookingPaymentView = {
  tone: 'success' | 'warning' | 'danger';
  message: string;
  showPrimaryCta: boolean;
  showRetryConfirmation: boolean;
};
