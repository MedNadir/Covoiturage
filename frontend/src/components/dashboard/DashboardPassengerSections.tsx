import { DashboardList } from '../DashboardList';
import type { PassengerRideCardDto } from '../../lib/mappers/passenger-ride-card.mapper';

interface DashboardPassengerSectionsProps {
  available: PassengerRideCardDto[];
  closed: PassengerRideCardDto[];
  pending: PassengerRideCardDto[];
  payable: PassengerRideCardDto[];
  confirmed: PassengerRideCardDto[];
  history: PassengerRideCardDto[];
  autoOpenTripId: string | null;
  onAutoOpened: () => void;
  onReservationChanged: () => void;
}

export function DashboardPassengerSections({
  available,
  closed,
  pending,
  payable,
  confirmed,
  history,
  autoOpenTripId,
  onAutoOpened,
  onReservationChanged,
}: DashboardPassengerSectionsProps) {
  return (
    <>
      <DashboardList
        title="Trajets disponibles"
        subtitle="Pour demain et les prochains jours"
        sectionId="trajets-disponibles"
        rides={available}
        autoOpenTripId={autoOpenTripId}
        onAutoOpened={onAutoOpened}
        onReservationChanged={onReservationChanged}
      />

      <DashboardList
        title="Mes reservations expirees/refusees"
        subtitle="Historique des demandes non finalisees"
        sectionId="trajets-annules"
        rides={closed}
        autoOpenTripId={autoOpenTripId}
        onAutoOpened={onAutoOpened}
      />

      <DashboardList
        title="Mes demandes"
        subtitle="Demandes envoyées en attente de réponse"
        sectionId="mes-demandes"
        rides={pending}
        autoOpenTripId={autoOpenTripId}
        onAutoOpened={onAutoOpened}
        onReservationChanged={onReservationChanged}
      />

      <DashboardList
        title="Mes réservations à payer"
        subtitle="Réservations acceptées, paiement disponible"
        sectionId="mes-reservations-payer"
        rides={payable}
        autoOpenTripId={autoOpenTripId}
        onAutoOpened={onAutoOpened}
        onReservationChanged={onReservationChanged}
      />

      <DashboardList
        title="Mes trajets confirmés"
        subtitle="Réservations confirmées"
        sectionId="mes-trajets-confirmes"
        rides={confirmed}
        autoOpenTripId={autoOpenTripId}
        onAutoOpened={onAutoOpened}
      />

      <DashboardList
        title="Historique des courses"
        subtitle="Trajets confirmes deja effectues"
        sectionId="historique-courses"
        rides={history}
        autoOpenTripId={autoOpenTripId}
        onAutoOpened={onAutoOpened}
      />
    </>
  );
}
