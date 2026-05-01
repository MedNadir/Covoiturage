import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  reservationsApi,
  type DriverPendingReservation,
  type PassengerReservationRecord,
} from '../lib/api/reservations.api';
import { tripsApi, type TripDashboardViewDto } from '../lib/api/trips.api';
import { usersApi, type UserStatsDto } from '../lib/api/users.api';
import type { PassengerRideCardDto } from '../lib/mappers/passenger-ride-card.mapper';
import { ApiError } from '../lib/api/client';
import { useAuth } from '../contexts/AuthContext';

const MIN_POLLING_INTERVAL_MS = 30_000;
const MAX_POLLING_BACKOFF_MS = 5 * 60_000;
const MAX_BACKOFF_STEP = 4;

type LoadOutcome = {
  had429: boolean;
  successCount: number;
  failedCount: number;
};

function isRateLimitError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429;
}

function logDashboardError(scope: string, error: unknown): void {
  if (error instanceof ApiError) {
    console.error(
      `[Dashboard] ${scope} failed (${error.status})`,
      error.details ?? error.message,
    );
    return;
  }

  console.error(`[Dashboard] ${scope} failed`, error);
}

function computePollingDelay(backoffStep: number): number {
  const delay = MIN_POLLING_INTERVAL_MS * 2 ** backoffStep;
  return Math.min(delay, MAX_POLLING_BACKOFF_MS);
}

export interface DashboardData {
  otherRides: PassengerRideCardDto[];
  passengerReservations: PassengerReservationRecord[];
  driverPendingReservations: DriverPendingReservation[];
  myRides: TripDashboardViewDto[];
  myHistoryRides: TripDashboardViewDto[];
  stats: UserStatsDto;
  loadPassengerData: () => Promise<void>;
  loadDriverData: () => Promise<void>;
  setOtherRides: (rides: PassengerRideCardDto[]) => void;
}

export function useDashboardData(isDriverMode: boolean): DashboardData {
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const [otherRides, setOtherRides] = useState<PassengerRideCardDto[]>([]);
  const [passengerReservations, setPassengerReservations] = useState<
    PassengerReservationRecord[]
  >([]);
  const [driverPendingReservations, setDriverPendingReservations] = useState<
    DriverPendingReservation[]
  >([]);
  const [myRides, setMyRides] = useState<TripDashboardViewDto[]>([]);
  const [myHistoryRides, setMyHistoryRides] = useState<TripDashboardViewDto[]>([]);
  const [stats, setStats] = useState<UserStatsDto>({
    monthlyEarnings: 0,
    monthlySaved: 0,
    co2Avoided: 0,
    completedTripsCount: 0,
  });
  const pollingTimerRef = useRef<number | null>(null);
  const pollingBackoffRef = useRef(0);
  const isAuthReady = !isAuthLoading && isAuthenticated;

  const clearPollingTimer = useCallback(() => {
    if (pollingTimerRef.current === null) {
      return;
    }

    window.clearTimeout(pollingTimerRef.current);
    pollingTimerRef.current = null;
  }, []);

  const loadPassengerDataInternal = useCallback(async (): Promise<LoadOutcome> => {
    const [ridesResult, reservationsResult] = await Promise.allSettled([
      tripsApi.getDashboardTrips({ view: 'passenger' }),
      reservationsApi.getMine(),
    ]);

    let successCount = 0;
    let failedCount = 0;
    let had429 = false;

    if (ridesResult.status === 'fulfilled') {
      setOtherRides(ridesResult.value as PassengerRideCardDto[]);
      successCount += 1;
    } else {
      failedCount += 1;
      had429 = had429 || isRateLimitError(ridesResult.reason);
      logDashboardError('GET /trips/dashboard', ridesResult.reason);
    }

    if (reservationsResult.status === 'fulfilled') {
      setPassengerReservations(reservationsResult.value);
      successCount += 1;
    } else {
      failedCount += 1;
      had429 = had429 || isRateLimitError(reservationsResult.reason);
      logDashboardError('GET /reservations/me', reservationsResult.reason);
    }

    return { had429, successCount, failedCount };
  }, []);

  const loadDriverDataInternal = useCallback(async (): Promise<LoadOutcome> => {
    const [ridesResult, pendingResult, historyResult] = await Promise.allSettled([
      tripsApi.getMyTrips(),
      reservationsApi.getDriverPending(),
      tripsApi.getMyTripsHistory(),
    ]);

    let successCount = 0;
    let failedCount = 0;
    let had429 = false;

    if (ridesResult.status === 'fulfilled') {
      setMyRides(ridesResult.value);
      successCount += 1;
    } else {
      failedCount += 1;
      had429 = had429 || isRateLimitError(ridesResult.reason);
      logDashboardError('GET /trips/me', ridesResult.reason);
    }

    if (pendingResult.status === 'fulfilled') {
      setDriverPendingReservations(pendingResult.value);
      successCount += 1;
    } else {
      failedCount += 1;
      had429 = had429 || isRateLimitError(pendingResult.reason);
      logDashboardError('GET /reservations/driver/pending', pendingResult.reason);
    }

    if (historyResult.status === 'fulfilled') {
      setMyHistoryRides(historyResult.value);
      successCount += 1;
    } else {
      failedCount += 1;
      had429 = had429 || isRateLimitError(historyResult.reason);
      logDashboardError('GET /trips/me/history', historyResult.reason);
    }

    return { had429, successCount, failedCount };
  }, []);

  const loadPassengerData = useCallback(async () => {
    try {
      const result = await loadPassengerDataInternal();
      if (result.failedCount > 0 && result.successCount === 0) {
        toast.error('Impossible de charger les données passager');
      }
    } catch (error) {
      logDashboardError('Passenger dashboard load', error);
      toast.error('Impossible de charger les données passager');
    }
  }, [loadPassengerDataInternal]);

  const loadDriverData = useCallback(async () => {
    try {
      const result = await loadDriverDataInternal();
      if (result.failedCount > 0 && result.successCount === 0) {
        toast.error('Impossible de charger les données conducteur');
      }
    } catch (error) {
      logDashboardError('Driver dashboard load', error);
      toast.error('Impossible de charger les données conducteur');
    }
  }, [loadDriverDataInternal]);

  useEffect(() => {
    if (!isAuthReady) {
      return;
    }

    pollingBackoffRef.current = 0;
    clearPollingTimer();

    if (isDriverMode) {
      setOtherRides([]);
      setPassengerReservations([]);
      void loadDriverData();
    } else {
      setMyRides([]);
      setMyHistoryRides([]);
      setDriverPendingReservations([]);
      void loadPassengerData();
    }
  }, [
    clearPollingTimer,
    isAuthReady,
    isDriverMode,
    loadDriverData,
    loadPassengerData,
  ]);

  useEffect(() => {
    if (!isAuthReady) {
      clearPollingTimer();
      return;
    }

    let cancelled = false;

    const runPollingCycle = async () => {
      if (cancelled || document.hidden) {
        clearPollingTimer();
        return;
      }

      const outcome = isDriverMode
        ? await loadDriverDataInternal()
        : await loadPassengerDataInternal();

      // Backoff progressif si 429 OU si tout a echoue
      // (evite la boucle agressive en cas d'auth flicker / serveur down).
      const allFailed = outcome.successCount === 0 && outcome.failedCount > 0;
      pollingBackoffRef.current =
        outcome.had429 || allFailed
          ? Math.min(pollingBackoffRef.current + 1, MAX_BACKOFF_STEP)
          : 0;

      const nextDelay = computePollingDelay(pollingBackoffRef.current);
      clearPollingTimer();
      pollingTimerRef.current = window.setTimeout(() => {
        void runPollingCycle();
      }, nextDelay);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        clearPollingTimer();
        return;
      }

      pollingBackoffRef.current = 0;
      clearPollingTimer();
      pollingTimerRef.current = window.setTimeout(() => {
        void runPollingCycle();
      }, MIN_POLLING_INTERVAL_MS);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!document.hidden) {
      pollingTimerRef.current = window.setTimeout(() => {
        void runPollingCycle();
      }, MIN_POLLING_INTERVAL_MS);
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearPollingTimer();
    };
  }, [
    clearPollingTimer,
    isAuthReady,
    isDriverMode,
    loadDriverDataInternal,
    loadPassengerDataInternal,
  ]);

  useEffect(() => {
    if (!isAuthReady) {
      return;
    }

    let cancelled = false;

    usersApi
      .getStats()
      .then((nextStats) => {
        if (!cancelled) {
          setStats(nextStats);
        }
      })
      .catch((error) => {
        logDashboardError('GET /users/me/stats', error);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthReady]);

  useEffect(() => {
    return () => {
      clearPollingTimer();
    };
  }, [clearPollingTimer]);

  return {
    otherRides,
    passengerReservations,
    driverPendingReservations,
    myRides,
    myHistoryRides,
    stats,
    loadPassengerData,
    loadDriverData,
    setOtherRides,
  };
}
