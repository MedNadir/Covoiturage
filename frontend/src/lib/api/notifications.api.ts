import { apiRequest } from './client';

interface BackendNotificationMetadata {
  avatar?: string;
  actionUrl?: string;
  proposalData?: {
    proposalId: string;
    passengerName: string;
    from: string;
    to: string;
    date: string;
  };
}

export interface BackendNotification {
  id: string;
  type: 'booking' | 'message' | 'reminder' | 'payment' | 'system' | 'proposal';
  title: string;
  message: string;
  read: boolean;
  actionUrl?: string;
  createdAt: string;
  updatedAt?: string;
  metadata?: BackendNotificationMetadata;
}

export const notificationsApi = {
  getAll() {
    return apiRequest<BackendNotification[]>('/users/me/notifications');
  },

  markAsRead(notificationId: string) {
    return apiRequest<{ id: string; read: boolean }>(`/users/me/notifications/${notificationId}/read`, {
      method: 'PATCH',
    });
  },

  markAllAsRead() {
    return apiRequest<{ success: boolean }>('/users/me/notifications/read-all', {
      method: 'POST',
    });
  },

  delete(notificationId: string) {
    return apiRequest<{ success: boolean }>(`/users/me/notifications/${notificationId}`, {
      method: 'DELETE',
    });
  },
};

