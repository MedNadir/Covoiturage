export class TripDashboardViewDto {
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

