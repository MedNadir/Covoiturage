import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Star } from 'lucide-react';
import { Navbar } from './Navbar';
import { PageHeader } from './PageHeader';
import { RideCard } from './RideCard';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { useApp } from '../contexts/AppContext';
import { reservationsApi, type PassengerReservationRecord } from '../lib/api/reservations.api';
import { tripsApi, type TripDashboardViewDto } from '../lib/api/trips.api';
import { groupPassengerReservations } from '../lib/reservations/reservation-selectors';
import { safeStorage } from '../lib/safeStorage';
import { RatingModal } from './RatingModal';

export function HistoryPage() {
  const { isDriverMode } = useApp();
  const [isLoading, setIsLoading] = useState(true);
  const [passengerReservations, setPassengerReservations] = useState<PassengerReservationRecord[]>([]);
  const [driverHistoryRides, setDriverHistoryRides] = useState<TripDashboardViewDto[]>([]);
  const [isRatingOpen, setIsRatingOpen] = useState(false);
  const [ratingRide, setRatingRide] = useState<TripDashboardViewDto | null>(null);
  const [ratingRefreshKey, setRatingRefreshKey] = useState(0);

  const loadPassengerHistory = useCallback(async () => {
    const reservations = await reservationsApi.getMine();
    setPassengerReservations(reservations);
  }, []);

  const loadDriverHistory = useCallback(async () => {
    const rides = await tripsApi.getMyTripsHistory();
    setDriverHistoryRides(rides);
  }, []);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      if (isDriverMode) {
        await loadDriverHistory();
      } else {
        await loadPassengerHistory();
      }
    } finally {
      setIsLoading(false);
    }
  }, [isDriverMode, loadDriverHistory, loadPassengerHistory]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const passengerHistory = useMemo(
    () => groupPassengerReservations(passengerReservations).history,
    [passengerReservations],
  );

  const historyRides = isDriverMode ? driverHistoryRides : passengerHistory;

  const ratedRideIds = useMemo(() => {
    const rawRatings = JSON.parse(safeStorage.getItem('ratings') || '[]');
    return new Set(
      rawRatings
        .filter((item: any) => item.userType === 'driver')
        .map((item: any) => item.rideId),
    );
  }, [ratingRefreshKey]);

  const handleOpenRating = (ride: TripDashboardViewDto) => {
    setRatingRide(ride);
    setIsRatingOpen(true);
  };

  const handleCloseRating = () => {
    setIsRatingOpen(false);
    setRatingRide(null);
    setRatingRefreshKey((prev) => prev + 1);
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar onPublishRide={() => {}} />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <PageHeader
          title="Historique des courses"
          subtitle={
            isDriverMode
              ? 'Trajets conduits deja termines'
              : 'Trajets confirmes deja effectues'
          }
        />

        {isLoading ? (
          <Card className="p-8 text-center">
            <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-muted-foreground" />
            <p className="text-muted-foreground">Chargement de l&apos;historique...</p>
          </Card>
        ) : historyRides.length === 0 ? (
          <Card className="p-8 text-center text-muted-foreground">
            Aucun trajet dans l&apos;historique.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
            {historyRides.map((ride) => (
              <div key={ride.id} className="h-full">
                <RideCard ride={ride} onReservationChanged={() => { void loadData(); }} />
                {!isDriverMode && (
                  <Button
                    type="button"
                    variant={ratedRideIds.has(ride.id) ? 'outline' : 'default'}
                    className="mt-3 w-full"
                    onClick={() => handleOpenRating(ride)}
                  >
                    <Star className="mr-2 h-4 w-4" />
                    {ratedRideIds.has(ride.id) ? 'Modifier mon evaluation' : 'Evaluer le conducteur'}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      {ratingRide && (
        <RatingModal
          isOpen={isRatingOpen}
          onClose={handleCloseRating}
          rideId={ratingRide.id}
          userName={ratingRide.driverName}
          userType="driver"
        />
      )}
    </div>
  );
}
