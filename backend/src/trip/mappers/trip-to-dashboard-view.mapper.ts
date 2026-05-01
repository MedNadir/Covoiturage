import { TripWithDriver } from '../trip.types';
import { TripDashboardViewDto } from '../dtos/trip-dashboard-view.dto';

export class TripToDashboardViewMapper {
  static map(trip: TripWithDriver): TripDashboardViewDto {
    const driverName = [trip.driver.firstName, trip.driver.lastName]
      .filter(Boolean)
      .join(' ')
      .trim() || trip.driver.email;

    const date = new Date(trip.departureTime);
    const formatter = new Intl.DateTimeFormat('fr-FR', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    const formattedDate = formatter.format(date);

    const time = date.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    let recurringDays: string[] | undefined;
    if (trip.recurringDays) {
      try {
        recurringDays = JSON.parse(trip.recurringDays);
      } catch {
        // Fallback: ignore si parsing échoue
      }
    }

    return {
      id: trip.id,
      driverName,
      driverImage: null,
      driverRating: null,
      from: trip.departureLabel,
      to: trip.destinationLabel,
      departureTime: trip.departureTime.toISOString(),
      date: formattedDate,
      time,
      availableSeats: trip.availableSeats,
      price: trip.price,
      isRecurring: trip.isRecurring,
      recurringDays,
      departureLocation: {
        name: trip.departureLabel,
        lat: trip.departureLat,
        lng: trip.departureLng,
      },
      arrivalLocation: {
        name: trip.destinationLabel,
        lat: trip.destinationLat,
        lng: trip.destinationLng,
      },
    };
  }

  static mapMany(trips: TripWithDriver[]): TripDashboardViewDto[] {
    return trips.map((trip) => this.map(trip));
  }
}

