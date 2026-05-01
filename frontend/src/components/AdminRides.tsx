import { useEffect, useMemo, useState } from 'react';
import { Car, Users, MapPin } from 'lucide-react';
import { AdminLayout } from './AdminLayout';
import { Card } from './ui/card';
import { adminApi, type AdminTripListItem } from '../lib/api/admin.api';
import { ApiError } from '../lib/api/client';

function driverName(trip: AdminTripListItem) {
  return [trip.driver.firstName, trip.driver.lastName].filter(Boolean).join(' ').trim() || trip.driver.email;
}

export default function AdminRides() {
  const [trips, setTrips] = useState<AdminTripListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const loadTrips = async () => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const data = await adminApi.listTrips();
        setTrips(data);
      } catch (error) {
        setErrorMessage(
          error instanceof ApiError ? error.message : 'Impossible de charger les trajets admin.',
        );
      } finally {
        setIsLoading(false);
      }
    };

    void loadTrips();
  }, []);

  const stats = useMemo(() => {
    const active = trips.filter((trip) => trip.status === 'ACTIVE').length;
    const cancelled = trips.filter((trip) => trip.status === 'CANCELLED').length;
    const seatsUsed = trips.reduce((sum, trip) => sum + trip.bookedSeats, 0);
    return { active, cancelled, seatsUsed };
  }, [trips]);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Trajets</h1>
          <p className="text-muted-foreground">Supervision des trajets publies.</p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Trajets actifs</p>
            <p className="mt-1 text-2xl font-semibold">{stats.active}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Trajets annules</p>
            <p className="mt-1 text-2xl font-semibold">{stats.cancelled}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Places reservees</p>
            <p className="mt-1 text-2xl font-semibold">{stats.seatsUsed}</p>
          </Card>
        </div>

        {isLoading && <Card className="p-4 text-muted-foreground">Chargement des trajets...</Card>}

        {!isLoading && errorMessage && <Card className="p-4 text-red-600">{errorMessage}</Card>}

        {!isLoading && !errorMessage && trips.length === 0 && (
          <Card className="p-4 text-muted-foreground">Aucun trajet disponible.</Card>
        )}

        {!isLoading && !errorMessage && trips.length > 0 && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-4 py-3 text-left">Conducteur</th>
                    <th className="px-4 py-3 text-left">Trajet</th>
                    <th className="px-4 py-3 text-left">Depart</th>
                    <th className="px-4 py-3 text-left">Places</th>
                    <th className="px-4 py-3 text-left">Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {trips.map((trip) => {
                    const totalSeats = trip.totalSeats ?? trip.availableSeats + trip.bookedSeats;
                    return (
                      <tr key={trip.id} className="border-t">
                        <td className="px-4 py-3">
                          <p className="font-medium">{driverName(trip)}</p>
                          <p className="text-xs text-muted-foreground">{trip.driver.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="flex items-center gap-1">
                            <MapPin className="h-4 w-4 text-muted-foreground" />
                            {trip.departureLabel} → {trip.destinationLabel}
                          </p>
                        </td>
                        <td className="px-4 py-3">{new Date(trip.departureTime).toLocaleString('fr-CA')}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-4 w-4 text-muted-foreground" />
                            {trip.bookedSeats}/{totalSeats}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={
                            trip.status === 'ACTIVE'
                              ? 'text-green-700'
                              : trip.status === 'CANCELLED'
                                ? 'text-red-600'
                                : 'text-muted-foreground'
                          }>
                            {trip.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
          <Car className="h-3.5 w-3.5" />
          Donnees lues depuis /admin/trips (backend).
        </p>
      </div>
    </AdminLayout>
  );
}
