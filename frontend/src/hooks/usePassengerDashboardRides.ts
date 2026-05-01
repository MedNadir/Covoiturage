import { useMemo } from 'react';
import {
  groupPassengerReservations,
  selectClosedTripIds,
} from '../lib/reservations/reservation-selectors';
import type { PassengerReservationRecord } from '../lib/api/reservations.types';
import type { PassengerRideCardDto } from '../lib/mappers/passenger-ride-card.mapper';

interface UsePassengerDashboardRidesInput {
  otherRides: PassengerRideCardDto[];
  passengerReservations: PassengerReservationRecord[];
}

function hasBookableSeats(ride: PassengerRideCardDto): boolean {
  return ride.availableSeats > 0;
}

function departsInFuture(ride: PassengerRideCardDto): boolean {
  const departureAt = Date.parse(ride.departureTime);
  if (Number.isNaN(departureAt)) {
    return true;
  }

  return departureAt > Date.now();
}

function isVisibleRide(
  ride: PassengerRideCardDto,
  closedTripIds: Set<string>,
): boolean {
  return !closedTripIds.has(ride.id) && hasBookableSeats(ride) && departsInFuture(ride);
}

export function usePassengerDashboardRides({
  otherRides,
  passengerReservations,
}: UsePassengerDashboardRidesInput) {
  const groups = useMemo(
    () => groupPassengerReservations(passengerReservations),
    [passengerReservations],
  );

  const availableRides = useMemo(() => {
    if (otherRides.length === 0) return otherRides;
    const closedTripIds = selectClosedTripIds(passengerReservations);
    return otherRides.filter((ride) => isVisibleRide(ride, closedTripIds));
  }, [otherRides, passengerReservations]);

  return {
    pending: groups.pending,
    payable: groups.payable,
    confirmed: groups.confirmedUpcoming,
    history: groups.history,
    closed: groups.closed,
    available: availableRides,
  };
}
