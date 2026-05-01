import type { BackendNotification } from '../../lib/api/notifications.api';

export interface Notification {
  id: string;
  type:
    | 'booking'
    | 'message'
    | 'reminder'
    | 'payment'
    | 'system'
    | 'proposal'
    | 'batch'
    | 'reservation.updated';
  title: string;
  message: string;
  time: string;
  read: boolean;
  avatar?: string;
  actionUrl?: string;
  reservationId?: string;
  proposalData?: {
    proposalId: string;
    passengerName: string;
    from: string;
    to: string;
    date: string;
  };
}

type NotificationSubscriber = (notification: Notification) => void;

const subscribers = new Set<NotificationSubscriber>();

export function subscribe(listener: NotificationSubscriber): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

export function publishNotification(notification: Notification): void {
  subscribers.forEach((listener) => {
    try {
      listener(notification);
    } catch (error) {
      console.error('Notification subscriber failed:', error);
    }
  });
}

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();

  const mins = Math.floor(diffMs / 60000);
  const hours = Math.floor(diffMs / 3600000);
  const days = Math.floor(diffMs / 86400000);

  if (mins < 1) return "À l'instant";
  if (mins < 60) return `Il y a ${mins} minute${mins > 1 ? 's' : ''}`;
  if (hours < 24) return `Il y a ${hours} heure${hours > 1 ? 's' : ''}`;
  if (days < 7) return `Il y a ${days} jour${days > 1 ? 's' : ''}`;

  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

export function mapBackendNotification(raw: BackendNotification): Notification {
  return {
    id: raw.id,
    type: raw.type as Notification['type'],
    title: raw.title,
    message: raw.message,
    time: formatRelativeTime(raw.createdAt),
    read: raw.read,
    avatar: raw.metadata?.avatar,
    actionUrl: raw.actionUrl ?? raw.metadata?.actionUrl,
    reservationId: raw.metadata?.reservationId,
    proposalData: raw.metadata?.proposalData,
  };
}

export function toNotification(
  raw: BackendNotification | Notification,
): Notification {
  if ('createdAt' in raw && !('time' in raw)) {
    return mapBackendNotification(raw as BackendNotification);
  }
  return raw as Notification;
}

export function upsertNotification(
  previous: Notification[],
  next: Notification,
): Notification[] {
  const existingIndex = previous.findIndex((item) => item.id === next.id);
  if (existingIndex >= 0) {
    const updated = [...previous];
    updated[existingIndex] = next;
    return updated;
  }
  return [next, ...previous];
}

export function createClientNotification(
  notification: Omit<Notification, 'id'>,
): Notification {
  return {
    ...notification,
    id: Date.now().toString(),
  };
}
