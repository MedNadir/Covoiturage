import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useApp } from '../contexts/AppContext';

const DRIVER_MODE_SYNC_STORAGE_KEY = 'driverModeSync';
const DRIVER_MODE_SYNC_MIN_INTERVAL_MS = 30_000;

/**
 * Synchronise AppContext.isDriverMode avec AuthContext.user.isDriverMode
 * S'exécute après que AuthContext ait chargé l'utilisateur du backend
 */
export function SyncDriverMode() {
  const { user, isLoading, isAuthenticated, refreshUser } = useAuth();
  const { setDriverMode } = useApp();
  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const lastSyncAtRef = useRef(0);

  const syncFromBackend = useCallback((): Promise<void> => {
    if (syncInFlightRef.current) {
      return syncInFlightRef.current;
    }

    const now = Date.now();
    if (now - lastSyncAtRef.current < DRIVER_MODE_SYNC_MIN_INTERVAL_MS) {
      return Promise.resolve();
    }

    lastSyncAtRef.current = now;
    const request = refreshUser()
      .catch((error) => {
        console.warn('Driver mode sync failed:', error);
      })
      .finally(() => {
        syncInFlightRef.current = null;
      });

    syncInFlightRef.current = request;
    return request;
  }, [refreshUser]);

  useEffect(() => {
    // Ne rien faire si AuthContext est encore en train de charger
    if (isLoading) return;

    if (user) {
      // Source de verite: backend via user.isDriverMode
      setDriverMode(user.isDriverMode);
      return;
    }

    // Utilisateur deconnecte: revenir au mode passager par defaut
    setDriverMode(false);
  }, [user, isLoading, setDriverMode]); // Synchronisation uniquement sur changements auth

  useEffect(() => {
    if (!isAuthenticated) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void syncFromBackend();
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === DRIVER_MODE_SYNC_STORAGE_KEY) {
        void syncFromBackend();
      }
    };

    const handleFocus = () => {
      void syncFromBackend();
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, [isAuthenticated, syncFromBackend]);

  return null;
}

