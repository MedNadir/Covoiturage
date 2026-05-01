import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CreditCard, UserRound } from 'lucide-react';
import { AdminLayout } from './AdminLayout';
import { Card } from './ui/card';
import { adminApi, type AdminReservationListItem } from '../lib/api/admin.api';
import { ApiError } from '../lib/api/client';

function personName(firstName: string | null, lastName: string | null, email: string) {
  return [firstName, lastName].filter(Boolean).join(' ').trim() || email;
}

export default function AdminReservations() {
  const [reservations, setReservations] = useState<AdminReservationListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const loadReservations = async () => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const data = await adminApi.listReservations();
        setReservations(data);
      } catch (error) {
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : 'Impossible de charger les reservations admin.',
        );
      } finally {
        setIsLoading(false);
      }
    };

    void loadReservations();
  }, []);

  const stats = useMemo(() => {
    const pending = reservations.filter((reservation) => reservation.status === 'PENDING').length;
    const confirmed = reservations.filter((reservation) => reservation.status === 'CONFIRMED').length;
    const cancelled = reservations.filter((reservation) => reservation.status === 'CANCELLED').length;
    return { pending, confirmed, cancelled };
  }, [reservations]);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Reservations</h1>
          <p className="text-muted-foreground">Suivi des reservations passagers.</p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">En attente</p>
            <p className="mt-1 text-2xl font-semibold">{stats.pending}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Confirmees</p>
            <p className="mt-1 text-2xl font-semibold">{stats.confirmed}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Annulees</p>
            <p className="mt-1 text-2xl font-semibold">{stats.cancelled}</p>
          </Card>
        </div>

        {isLoading && <Card className="p-4 text-muted-foreground">Chargement des reservations...</Card>}

        {!isLoading && errorMessage && <Card className="p-4 text-red-600">{errorMessage}</Card>}

        {!isLoading && !errorMessage && reservations.length === 0 && (
          <Card className="p-4 text-muted-foreground">Aucune reservation disponible.</Card>
        )}

        {!isLoading && !errorMessage && reservations.length > 0 && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-4 py-3 text-left">Passager</th>
                    <th className="px-4 py-3 text-left">Conducteur</th>
                    <th className="px-4 py-3 text-left">Trajet</th>
                    <th className="px-4 py-3 text-left">Places</th>
                    <th className="px-4 py-3 text-left">Paiement</th>
                    <th className="px-4 py-3 text-left">Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {reservations.map((reservation) => (
                    <tr key={reservation.id} className="border-t">
                      <td className="px-4 py-3">
                        <p className="font-medium inline-flex items-center gap-1">
                          <UserRound className="h-4 w-4 text-muted-foreground" />
                          {personName(
                            reservation.passenger.firstName,
                            reservation.passenger.lastName,
                            reservation.passenger.email,
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">{reservation.passenger.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium">
                          {personName(
                            reservation.trip.driver.firstName,
                            reservation.trip.driver.lastName,
                            reservation.trip.driver.email,
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">{reservation.trip.driver.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p>{reservation.trip.departureLabel} → {reservation.trip.destinationLabel}</p>
                        <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5" />
                          {new Date(reservation.trip.departureTime).toLocaleString('fr-CA')}
                        </p>
                      </td>
                      <td className="px-4 py-3">{reservation.seatsReserved}</td>
                      <td className="px-4 py-3">
                        {reservation.payment ? (
                          <span className="inline-flex items-center gap-1">
                            <CreditCard className="h-4 w-4 text-muted-foreground" />
                            {reservation.payment.status}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Aucun</span>
                        )}
                      </td>
                      <td className="px-4 py-3">{reservation.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}
