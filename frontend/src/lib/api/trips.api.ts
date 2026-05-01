import { apiRequest } from './client';

export interface TripDriver {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
}

export interface ApiTrip {
  id: string;
  departureLabel: string;
  departureLat: number;
  departureLng: number;
  destinationLabel: string;
  destinationLat: number;
  destinationLng: number;
  departureTime: string;
  availableSeats: number;
  totalSeats: number | null;
  bookedSeats: number;
  price: number;
  status: 'ACTIVE' | 'CANCELLED' | 'COMPLETED';
  driverId: string;
  driver: TripDriver;
  isRecurring: boolean;
  recurringDays: string[] | null;
}

export interface ApiTripMatch extends ApiTrip {
  matchScore: number;
  matchBreakdown: {
    departure: number;
    destination: number;
    date: number;
    seats: number;
  };
}

export interface SearchTripsQuery {
  from?: string;
  to?: string;
  date?: string;
  dateMin?: string;
  dateMax?: string;
  tzOffsetMinutes?: number;
  tzOffsetMinutesStart?: number;
  tzOffsetMinutesEnd?: number;
  departureLat?: number;
  departureLng?: number;
  destinationLat?: number;
  destinationLng?: number;
  radiusKm?: number;
  seatsMin?: number;
  priceMax?: number;
  sort?: 'departure_asc' | 'price_asc' | 'price_desc' | 'distance_asc';
  view?: 'driver' | 'passenger' | 'all';
  page?: number;
  limit?: number;
}

/**
 * Payload pour créer ou mettre à jour un trajet depuis le formulaire frontend.
 * Utilisé en create (POST) et edit (PATCH) mode.
 */
export interface TripFormPayload {
  departureLabel: string;
  departureLat: number;
  departureLng: number;
  destinationLabel: string;
  destinationLat: number;
  destinationLng: number;
  departureTime?: string;
  departureTimes?: string[];
  recurringDays?: string[];
  availableSeats: number;
  price: number;
}

export interface UpdateTripPayload {
  departureLabel?: string;
  departureLat?: number;
  departureLng?: number;
  destinationLabel?: string;
  destinationLat?: number;
  destinationLng?: number;
  departureTime?: string;
  departureTimes?: string[];
  recurringDays?: string[];
  availableSeats?: number;
  price?: number;
}

export interface TripDashboardViewDto {
  id: string;
  driverName: string;
  driverImage: string | null;
  driverRating: number | null;
  from: string;
  to: string;
  departureTime: string;
  date: string;
  time: string;
  availableSeats: number;
  price: number;
  isRecurring: boolean;
  recurringDays?: string[];
  departureLocation: {
    name: string;
    lat: number;
    lng: number;
  };
  arrivalLocation: {
    name: string;
    lat: number;
    lng: number;
  };
}

function queryString(params: SearchTripsQuery): string {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    searchParams.set(key, String(value));
  });

  const rendered = searchParams.toString();
  return rendered ? `?${rendered}` : '';
}

export const tripsApi = {
  search(params: SearchTripsQuery = {}) {
    return apiRequest<ApiTrip[]>(`/trips${queryString(params)}`);
  },

  matching(params: SearchTripsQuery = {}) {
    return apiRequest<ApiTripMatch[]>(`/trips/matching${queryString(params)}`);
  },

  getDashboardTrips(params: SearchTripsQuery = {}) {
    return apiRequest<TripDashboardViewDto[]>(`/trips/dashboard${queryString(params)}`);
  },

  getMyTrips() {
    return apiRequest<TripDashboardViewDto[]>('/trips/me');
  },

  getMyTripsHistory() {
    return apiRequest<TripDashboardViewDto[]>('/trips/me/history');
  },

  create(payload: TripFormPayload) {
    return apiRequest<ApiTrip | ApiTrip[]>('/trips', {
      method: 'POST',
      body: payload,
      useIdempotencyKey: true,
    });
  },

  update(tripId: string, payload: UpdateTripPayload) {
    return apiRequest<ApiTrip>(`/trips/${tripId}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  delete(tripId: string) {
    return apiRequest<void>(`/trips/${tripId}`, {
      method: 'DELETE',
    });
  },
};
