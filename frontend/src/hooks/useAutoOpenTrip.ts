import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { PassengerReservationRecord } from '../lib/api/reservations.types';

export function useAutoOpenTrip(reservations: PassengerReservationRecord[]) {
  const [searchParams, setSearchParams] = useSearchParams();

  const autoOpenTripIdFromQuery = searchParams.get('tripId');
  const autoOpenReservationId = searchParams.get('reservationId');

  const autoOpenTripId = useMemo(() => {
    if (autoOpenTripIdFromQuery) return autoOpenTripIdFromQuery;
    if (!autoOpenReservationId) return null;
    const reservation = reservations.find((item) => item.id === autoOpenReservationId);
    return reservation?.trip.id ?? null;
  }, [autoOpenTripIdFromQuery, autoOpenReservationId, reservations]);

  const handleAutoOpened = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete('tripId');
    next.delete('reservationId');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  return { autoOpenTripId, handleAutoOpened };
}
