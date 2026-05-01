import {
  isClosedDisplayState,
  isPaidDisplayState,
  isPayableDisplayState,
  isPendingDisplayState,
} from '../api/reservations.display-state';
import type { PassengerReservationRecord } from '../api/reservations.types';
import {
  toPassengerRideCard,
  type PassengerRideCardDto,
} from '../mappers/passenger-ride-card.mapper';

type PassengerGroups = {
  pending: PassengerRideCardDto[];
  payable: PassengerRideCardDto[];
  confirmedUpcoming: PassengerRideCardDto[];
  history: PassengerRideCardDto[];
  closed: PassengerRideCardDto[];
};

export function groupPassengerReservations(
  reservations: PassengerReservationRecord[],
  now: number = Date.now(),
): PassengerGroups {
  const pending: PassengerRideCardDto[] = [];
  const payable: PassengerRideCardDto[] = [];
  const confirmedUpcoming: PassengerRideCardDto[] = [];
  const history: PassengerRideCardDto[] = [];
  const closed: PassengerRideCardDto[] = [];

  for (const reservation of reservations) {
    const { displayState } = reservation;
    if (isPendingDisplayState(displayState)) {
      pending.push(toPassengerRideCard(reservation));
      continue;
    }
    if (isPayableDisplayState(displayState)) {
      payable.push(toPassengerRideCard(reservation));
      continue;
    }
    if (isPaidDisplayState(displayState)) {
      const departure = new Date(reservation.trip.departureTime).getTime();
      if (Number.isFinite(departure) && departure < now) {
        history.push(toPassengerRideCard(reservation));
      } else {
        confirmedUpcoming.push(toPassengerRideCard(reservation));
      }
      continue;
    }
    if (isClosedDisplayState(displayState)) {
      closed.push(toPassengerRideCard(reservation));
    }
  }

  return { pending, payable, confirmedUpcoming, history, closed };
}

export function selectClosedTripIds(
  reservations: PassengerReservationRecord[],
): Set<string> {
  const ids = new Set<string>();
  for (const reservation of reservations) {
    if (isClosedDisplayState(reservation.displayState)) {
      ids.add(reservation.trip.id);
    }
  }
  return ids;
}
