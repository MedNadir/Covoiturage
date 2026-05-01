import { useState } from 'react';
import { toast } from 'sonner';
import { Navbar } from './Navbar';
import PublishRideModal from './PublishRideModal';
import { Toaster } from './ui/sonner';
import { DashboardStatsCards } from './dashboard/DashboardStatsCards';
import { DashboardDriverSection } from './dashboard/DashboardDriverSection';
import { DashboardPassengerSections } from './dashboard/DashboardPassengerSections';
import { DashboardSearchForm } from './dashboard/DashboardSearchForm';
import { DashboardMapDialog } from './dashboard/DashboardMapDialog';
import { PassengerQuickLinks } from './dashboard/PassengerQuickLinks';
import { useApp } from '../contexts/AppContext';
import { useDashboardData } from '../hooks/useDashboardData';
import { useDashboardSearch } from '../hooks/useDashboardSearch';
import { useHashScroll } from '../hooks/useHashScroll';
import { usePassengerDashboardRides } from '../hooks/usePassengerDashboardRides';
import { useAutoOpenTrip } from '../hooks/useAutoOpenTrip';
import { tripsApi, type TripDashboardViewDto } from '../lib/api/trips.api';

export function DashboardContainer() {
  const { isDriverMode } = useApp();
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [editingRide, setEditingRide] = useState<TripDashboardViewDto | null>(null);

  const data = useDashboardData(isDriverMode);
  const passengerRides = usePassengerDashboardRides({
    otherRides: data.otherRides,
    passengerReservations: data.passengerReservations,
  });
  const { autoOpenTripId, handleAutoOpened } = useAutoOpenTrip(data.passengerReservations);
  const search = useDashboardSearch({ onResults: data.setOtherRides });
  useHashScroll();

  const handleDeleteRide = async (rideId: string) => {
    if (!confirm('Êtes-vous sûr de vouloir supprimer ce trajet ?')) return;
    try {
      await tripsApi.delete(rideId);
      await data.loadDriverData();
      toast.success('Trajet supprimé');
    } catch (error) {
      console.error(error);
      toast.error('Suppression impossible');
    }
  };

  const handlePublishClose = () => {
    setShowPublishModal(false);
    setEditingRide(null);
    if (isDriverMode) {
      void data.loadDriverData();
    } else {
      void data.loadPassengerData();
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Toaster />
      <Navbar onPublishRide={() => setShowPublishModal(true)} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="bg-gradient-to-br from-green-600 to-green-700 rounded-2xl p-6 sm:p-8 mb-8 text-white shadow-lg">
          <h1 className="mb-2 text-white">
            {isDriverMode ? 'Gérez vos trajets' : 'Trouvez votre covoiturage'}
          </h1>
          <p className="text-green-50 mb-6">
            {isDriverMode
              ? 'Publiez et modifiez vos trajets facilement'
              : "Partagez vos trajets avec d'autres étudiants de La Cité"}
          </p>

          {!isDriverMode && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-stretch">
              <PassengerQuickLinks
                counts={{
                  pending: passengerRides.pending.length,
                  confirmed: passengerRides.confirmed.length,
                  payable: passengerRides.payable.length,
                  available: passengerRides.available.length,
                  closed: passengerRides.closed.length,
                }}
              />
              <DashboardSearchForm state={search} />
            </div>
          )}
        </div>

        <DashboardStatsCards isDriverMode={isDriverMode} stats={data.stats} />

        {isDriverMode ? (
          <DashboardDriverSection
            driverPendingReservations={data.driverPendingReservations}
            myRides={data.myRides}
            myHistoryRides={data.myHistoryRides}
            onReload={data.loadDriverData}
            onOpenPublishModal={() => setShowPublishModal(true)}
            onEditRide={(ride) => {
              setEditingRide(ride);
              setShowPublishModal(true);
            }}
            onDeleteRide={handleDeleteRide}
          />
        ) : (
          <DashboardPassengerSections
            available={passengerRides.available}
            closed={passengerRides.closed}
            pending={passengerRides.pending}
            payable={passengerRides.payable}
            confirmed={passengerRides.confirmed}
            history={passengerRides.history}
            autoOpenTripId={autoOpenTripId}
            onAutoOpened={handleAutoOpened}
            onReservationChanged={() => {
              void data.loadPassengerData();
            }}
          />
        )}
      </main>

      <DashboardMapDialog
        mapDialogField={search.mapDialogField}
        mapContainerRef={search.mapContainerRef}
        mapPoint={search.mapPoint}
        isApplyingMapPoint={search.isApplyingMapPoint}
        onClose={() => search.setMapDialogField(null)}
        onApply={() => void search.handleApplyMapSelection()}
      />

      {showPublishModal && (
        <PublishRideModal
          onClose={handlePublishClose}
          editMode={!!editingRide}
          rideData={editingRide}
        />
      )}
    </div>
  );
}
