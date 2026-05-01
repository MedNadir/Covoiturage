import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../lib/api/client';
import { notificationsApi } from '../lib/api/notifications.api';
import { useAuth } from './AuthContext';
import {
  createClientNotification,
  mapBackendNotification,
  publishNotification,
  subscribe,
  toNotification,
  upsertNotification,
  type Notification,
} from './notification/notification.service';
import {
  connectNotificationSocket,
  disconnectNotificationSocket,
  type NotificationSocketPayload,
} from './notification/socket.service';

interface NotificationContextType {
  notifications: Notification[];
  unreadCount: number;
  messageUnreadCount: number;
  isLoading: boolean;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  addNotification: (notification: Omit<Notification, 'id'>) => void;
  deleteNotification: (id: string) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export type { Notification };
export { subscribe };

function logNotificationError(operation: string, error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    console.warn('Unauthorized: token expired');
  } else {
    console.error(`Failed to ${operation}:`, error);
  }
}

/**
 * NotificationProvider
 *
 * Rôle :
 *   Centralise les notifications utilisateur (cloche header + persistance
 *   serveur). Synchronise via REST au montage et reçoit les nouvelles
 *   notifications en temps réel via Socket.IO (gateway `/notifications`).
 *
 * Comportement :
 *   - Ne se connecte que si l'utilisateur est authentifié (lit useAuth).
 *   - Marquage lu/non lu optimiste : on met à jour l'UI immédiatement
 *     puis on envoie la requête backend.
 */
export function NotificationProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    let socketCleanup: (() => void) | null = null;

    const handleIncomingNotification = (raw: NotificationSocketPayload) => {
      const next = toNotification(raw);
      publishNotification(next);

      if (!mounted) {
        return;
      }

      setNotifications((previous) => upsertNotification(previous, next));
    };

    const loadInitialNotifications = async () => {
      try {
        setIsLoading(true);
        const backendNotifications = await notificationsApi.getAll();
        if (!mounted) {
          return;
        }

        setNotifications(backendNotifications.map(mapBackendNotification));
      } catch (error) {
        if (!mounted) {
          return;
        }

        console.error('Failed to load notifications:', error);
        setNotifications([]);
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    };

    if (!authLoading && isAuthenticated) {
      void loadInitialNotifications();
      const socket = connectNotificationSocket(handleIncomingNotification);
      socketCleanup = () => disconnectNotificationSocket(socket, handleIncomingNotification);
    } else if (!authLoading) {
      setNotifications([]);
      setIsLoading(false);
    }

    return () => {
      mounted = false;
      socketCleanup?.();
    };
  }, [authLoading, isAuthenticated]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read && item.type !== 'message').length,
    [notifications],
  );

  const messageUnreadCount = useMemo(
    () => notifications.filter((item) => !item.read && item.type === 'message').length,
    [notifications],
  );

  const markAsRead = async (id: string) => {
    try {
      await notificationsApi.markAsRead(id);
      setNotifications((previous) =>
        previous.map((item) => (item.id === id ? { ...item, read: true } : item)),
      );
    } catch (error) {
      logNotificationError('mark notification as read', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      await notificationsApi.markAllAsRead();
      setNotifications((previous) => previous.map((item) => ({ ...item, read: true })));
    } catch (error) {
      logNotificationError('mark all notifications', error);
    }
  };

  const deleteNotification = async (id: string) => {
    try {
      await notificationsApi.delete(id);
      setNotifications((previous) => previous.filter((item) => item.id !== id));
    } catch (error) {
      logNotificationError('delete notification', error);
    }
  };

  const addNotification = (notification: Omit<Notification, 'id'>) => {
    const next = createClientNotification(notification);
    publishNotification(next);
    setNotifications((previous) => [next, ...previous]);
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        messageUnreadCount,
        isLoading,
        markAsRead,
        markAllAsRead,
        addNotification,
        deleteNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
