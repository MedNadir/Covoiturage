import { Inbox, Plus } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { DashboardItem } from '../DashboardItem';
import { RideProposalCard } from '../RideProposalCard';
import { reservationsApi, type DriverPendingReservation } from '../../lib/api/reservations.api';
import { ApiError } from '../../lib/api/client';
import type { TripDashboardViewDto } from '../../lib/api/trips.api';

interface DashboardDriverSectionProps {
  driverPendingReservations: DriverPendingReservation[];
  myRides: TripDashboardViewDto[];
  myHistoryRides: TripDashboardViewDto[];
  onReload: () => Promise<void> | void;
  onOpenPublishModal: () => void;
  onEditRide: (ride: TripDashboardViewDto) => void;
  onDeleteRide: (rideId: string) => Promise<void> | void;
}

function toDriverProposal(reservation: DriverPendingReservation) {
  const passengerName =
    [reservation.passenger.firstName, reservation.passenger.lastName]
      .filter(Boolean)
      .join(' ')
      .trim() || reservation.passenger.email;
  const departureDate = new Date(reservation.trip.departureTime);

  return {
    id: reservation.id,
    passengerName,
    passengerImage: null,
    passengerRating: null,
    from: reservation.trip.departureLabel,
    to: reservation.trip.destinationLabel,
    date: departureDate.toLocaleDateString('fr-FR', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }),
    time: departureDate.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    requestedSeats: reservation.seatsReserved,
    proposedPrice: reservation.seatsReserved * reservation.trip.price,
    message: '',
    timestamp: "À l'instant",
  };
}

function isAcceptablePendingReservation(reservation: DriverPendingReservation): boolean {
  if (reservation.status !== 'PENDING') {
    return false;
  }

  const departureAt = Date.parse(reservation.trip.departureTime);
  if (!Number.isNaN(departureAt) && departureAt <= Date.now()) {
    return false;
  }

  return reservation.trip.availableSeats >= reservation.seatsReserved;
}

export function DashboardDriverSection({
  driverPendingReservations,
  myRides,
  myHistoryRides,
  onReload,
  onOpenPublishModal,
  onEditRide,
  onDeleteRide,
}: DashboardDriverSectionProps) {
  const [pendingById, setPendingById] = useState<Record<string, boolean>>({});
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const visiblePendingReservations = useMemo(() => {
    if (driverPendingReservations.length === 0) {
      return driverPendingReservations;
    }

    const dismissed = new Set(dismissedIds);
    return driverPendingReservations.filter((reservation) => {
      return (
        !dismissed.has(reservation.id) &&
        isAcceptablePendingReservation(reservation)
      );
    });
  }, [dismissedIds, driverPendingReservations]);

  const setReservationPending = useCallback((reservationId: string, pending: boolean) => {
    setPendingById((current) => {
      const next = { ...current };
      if (pending) {
        next[reservationId] = true;
      } else {
        delete next[reservationId];
      }
      return next;
    });
  }, []);

  const dismissReservation = useCallback((reservationId: string) => {
    setDismissedIds((current) => {
      if (current.includes(reservationId)) {
        return current;
      }
      return [...current, reservationId];
    });
  }, []);

  const handleAccept = useCallback(async (reservationId: string) => {
    if (pendingById[reservationId]) {
      return;
    }

    setReservationPending(reservationId, true);
    try {
      await reservationsApi.acceptReservation(reservationId);
      dismissReservation(reservationId);
      await onReload();
      toast.success('Réservation acceptée');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        dismissReservation(reservationId);
        toast.error('Plus de place disponible');
        return;
      }

      toast.error("Impossible d'accepter la réservation");
    } finally {
      setReservationPending(reservationId, false);
    }
  }, [dismissReservation, onReload, pendingById, setReservationPending]);

  const handleReject = useCallback(async (reservationId: string) => {
    if (pendingById[reservationId]) {
      return;
    }

    setReservationPending(reservationId, true);
    try {
      await reservationsApi.rejectReservation(reservationId);
      dismissReservation(reservationId);
      await onReload();
      toast.success('Réservation refusée');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        dismissReservation(reservationId);
        toast.error('Cette demande n’est plus disponible');
        return;
      }

      toast.error("Impossible de refuser la réservation");
    } finally {
      setReservationPending(reservationId, false);
    }
  }, [dismissReservation, onReload, pendingById, setReservationPending]);

  return (
    <>
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-foreground">Demandes de réservation</h2>
          <div className="flex items-center gap-2 px-3 py-1.5 bg-orange-100 dark:bg-orange-950/30 text-orange-700 rounded-full text-sm">
            <Inbox className="w-4 h-4" />
            {visiblePendingReservations.length}
          </div>
        </div>
        {visiblePendingReservations.length === 0 ? (
          <Card className="p-6 text-muted-foreground">Aucune demande en attente</Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {visiblePendingReservations.map((reservation) => (
              <RideProposalCard
                key={reservation.id}
                proposal={toDriverProposal(reservation)}
                isLoading={!!pendingById[reservation.id]}
                onAccept={(reservationId) => {
                  void handleAccept(reservationId);
                }}
                onReject={(reservationId) => {
                  void handleReject(reservationId);
                }}
              />
            ))}
          </div>
        )}
      </div>

      <div className="mb-8">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-foreground">Mes trajets</h2>
          <Button onClick={onOpenPublishModal} className="bg-green-600 hover:bg-green-700">
            <Plus className="w-4 h-4 mr-2" />
            Nouveau trajet
          </Button>
        </div>
        {myRides.length === 0 ? (
          <Card className="p-6 text-muted-foreground">Aucun trajet publié</Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {myRides.map((ride) => (
              <DashboardItem
                key={ride.id}
                ride={ride}
                variant="active"
                onEdit={onEditRide}
                onDelete={(rideId) => {
                  void onDeleteRide(rideId);
                }}
              />
            ))}
          </div>
        )}
      </div>

      <div id="historique-courses" className="mb-8">
        <h2 className="text-foreground mb-1">Historique des courses</h2>
        <p className="text-muted-foreground mb-4">Courses passées et trajets terminés</p>
        {myHistoryRides.length === 0 ? (
          <Card className="p-6 text-muted-foreground">Aucune course dans l&apos;historique</Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {myHistoryRides.map((ride) => (
              <DashboardItem key={`history-${ride.id}`} ride={ride} variant="history" />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
