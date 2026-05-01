import { TripStatus } from '@prisma/client';
import { CreatePaymentIntentDto } from '../dto/create-payment-intent.dto';

export type LegacyCreatePaymentIntentPayload = {
  tripId?: string;
  seats?: number;
  method?: CreatePaymentIntentDto['method'];
};

export type CreatePaymentIntentInput =
  | CreatePaymentIntentDto
  | LegacyCreatePaymentIntentPayload;

export type NormalizedCreateIntentInput = {
  reservationId: string;
  method: CreatePaymentIntentDto['method'];
};

export type PayableReservation = {
  id: string;
  tripId: string;
  seatsReserved: number;
  trip: {
    id: string;
    status: TripStatus;
    driverId: string;
    price: number;
    departureTime: Date;
    totalSeats: number | null;
    availableSeats: number;
    bookedSeats: number;
  };
};
