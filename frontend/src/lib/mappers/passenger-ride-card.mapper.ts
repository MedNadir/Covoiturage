import type { ReservationDisplayState } from '../api/reservations.display-state';
import type { PassengerReservationRecord } from '../api/reservations.api';
import type { TripDashboardViewDto } from '../api/trips.api';

export type PassengerRideCardDto = TripDashboardViewDto & {
  reservationId?: string;
  reservationDisplayState?: ReservationDisplayState;
};

export function toPassengerRideCard(
  reservation: PassengerReservationRecord,
): PassengerRideCardDto {
  const driverName =
    [reservation.trip.driver.firstName, reservation.trip.driver.lastName]
      .filter(Boolean)
      .join(' ')
      .trim() || reservation.trip.driver.email;

  const departureDate = new Date(reservation.trip.departureTime);

  return {
    id: reservation.trip.id,
    driverName,
    driverImage: null,
    driverRating: null,
    from: reservation.trip.departureLabel,
    to: reservation.trip.destinationLabel,
    departureTime: reservation.trip.departureTime,
    date: departureDate.toLocaleDateString('fr-FR', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }),
    time: departureDate.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    availableSeats: reservation.trip.availableSeats,
    price: reservation.trip.price,
    isRecurring: reservation.trip.isRecurring,
    recurringDays: [],
    departureLocation: {
      name: reservation.trip.departureLabel,
      lat: reservation.trip.departureLat,
      lng: reservation.trip.departureLng,
    },
    arrivalLocation: {
      name: reservation.trip.destinationLabel,
      lat: reservation.trip.destinationLat,
      lng: reservation.trip.destinationLng,
    },
    reservationId: reservation.id,
    reservationDisplayState: reservation.displayState,
  };
}
