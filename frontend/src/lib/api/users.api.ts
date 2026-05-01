import { apiRequest } from './client';
import { API_BASE_URL } from '../config';
import type {
  ApiUser,
  ChangePasswordPayload,
  CreateNotificationPayload,
  UpdatePreferencesPayload,
  UpdateProfilePayload,
  UserNotification,
  UserPreferences,
} from './types';

export interface UserStatsDto {
  monthlyEarnings: number;
  monthlySaved: number;
  co2Avoided: number;
  completedTripsCount: number;
}

export interface UploadProfileImageResponse {
  profileImageUrl: string;
}


function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;

  const cookies = document.cookie ? document.cookie.split(';') : [];
  for (const cookie of cookies) {
    const idx = cookie.indexOf('=');
    if (idx < 0) continue;
    const key = cookie.slice(0, idx).trim();
    if (key !== name) continue;
    return decodeURIComponent(cookie.slice(idx + 1).trim());
  }

  return null;
}

function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export const usersApi = {
  updateMe(payload: UpdateProfilePayload) {
    return apiRequest<ApiUser>('/users/me', {
      method: 'PATCH',
      body: payload,
    });
  },

  setDriverMode(enabled: boolean) {
    return apiRequest<ApiUser>('/users/me/driver-mode', {
      method: 'PATCH',
      body: { enabled },
    });
  },

  getPreferences() {
    return apiRequest<UserPreferences>('/users/me/preferences');
  },

  updatePreferences(payload: UpdatePreferencesPayload) {
    return apiRequest<UserPreferences>('/users/me/preferences', {
      method: 'PATCH',
      body: payload,
    });
  },

  getNotifications() {
    return apiRequest<UserNotification[]>('/users/me/notifications');
  },

  createNotification(payload: CreateNotificationPayload) {
    return apiRequest<UserNotification>('/users/me/notifications', {
      method: 'POST',
      body: payload,
    });
  },

  markNotificationAsRead(notificationId: string) {
    return apiRequest<{ success: true }>(
      `/users/me/notifications/${notificationId}/read`,
      {
        method: 'PATCH',
      },
    );
  },

  markAllNotificationsAsRead() {
    return apiRequest<{ success: true }>('/users/me/notifications/read-all', {
      method: 'POST',
      body: {},
    });
  },

  deleteNotification(notificationId: string) {
    return apiRequest<{ success: true }>(
      `/users/me/notifications/${notificationId}`,
      {
        method: 'DELETE',
      },
    );
  },

  deactivateMe() {
    return apiRequest<{ success: true; message: string }>('/users/me/deactivate', {
      method: 'POST',
      body: {},
    });
  },

  deleteMe(password: string) {
    return apiRequest<{ success: true; message: string }>('/users/me', {
      method: 'DELETE',
      body: { password },
    });
  },

  changePassword(payload: ChangePasswordPayload) {
    return apiRequest<{ success: true; message: string }>('/users/me/password', {
      method: 'PATCH',
      body: payload,
    });
  },

  getStats() {
    return apiRequest<UserStatsDto>('/users/me/stats');
  },

  async uploadProfileImage(file: File): Promise<UploadProfileImageResponse> {
    const formData = new FormData();
    formData.append('file', file);

    const csrfToken = readCookie('csrf_token');
    const headers: Record<string, string> = {};

    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }

    const response = await fetch(`${getApiBaseUrl()}/users/me/profile-image`, {
      method: 'POST',
      body: formData,
      headers,
      credentials: 'include',
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(data?.message || 'Erreur lors de l’upload de l’image');
    }

    return data as UploadProfileImageResponse;
  },
};
