import type { ApiTrip, ApiTripMatch } from '../api/trips.api';
import { formatDateForDisplay, formatTimeForDisplay } from '../utils/date';

export interface UiRide {
  id: string;
  driverId: string;
  driverName: string;
  driverImage: string;
  driverRating: number;
  from: string;
  to: string;
  date: string;
  time: string;
  availableSeats: number;
  totalSeats: number | null;
  price: number;
  departureLat: number;
  departureLng: number;
  destinationLat: number;
  destinationLng: number;
  status: 'ACTIVE' | 'CANCELLED' | 'COMPLETED';
  departureIso: string;
  matchScore?: number;
  isRecurring?: boolean;
  recurringDays?: string[] | null;
}

const DEFAULT_DRIVER_IMAGE =
  'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400';

export function mapApiTripToUiRide(trip: ApiTrip | ApiTripMatch): UiRide {
  const firstName = trip.driver.firstName?.trim() || '';
  const lastName = trip.driver.lastName?.trim() || '';

  return {
    id: trip.id,
    driverId: trip.driverId,
    driverName: `${firstName} ${lastName}`.trim() || trip.driver.email,
    driverImage: DEFAULT_DRIVER_IMAGE,
    driverRating: 5,
    from: trip.departureLabel,
    to: trip.destinationLabel,
    date: formatDateForDisplay(trip.departureTime),
    time: formatTimeForDisplay(trip.departureTime),
    availableSeats: trip.availableSeats,
    totalSeats: trip.totalSeats,
    price: trip.price ?? 0,
    departureLat: trip.departureLat,
    departureLng: trip.departureLng,
    destinationLat: trip.destinationLat,
    destinationLng: trip.destinationLng,
    status: trip.status,
    departureIso: trip.departureTime,
    matchScore: 'matchScore' in trip ? trip.matchScore : undefined,
    isRecurring: trip.isRecurring,
    recurringDays: trip.recurringDays,
  };
}

