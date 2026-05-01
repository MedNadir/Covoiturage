export type UserRole = 'PASSAGER' | 'CONDUCTEUR' | 'ADMIN';

export interface ApiUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: UserRole;
  isActive: boolean;
  isDriverMode: boolean;
  isDriver: boolean;
  phone?: string;
  bio?: string;
  profileImageUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionAuthResponse {
  user: ApiUser;
  message: string;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface ForgotPasswordResponse {
  success: true;
  message: string;
  resetToken?: string;
}

export interface ResetPasswordPayload {
  token: string;
  newPassword: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface UpdateProfilePayload {
  firstName?: string;
  lastName?: string;
  phone?: string;
  bio?: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
  confirmPassword?: string;
}

export interface UserPreferences {
  notifications: {
    booking: boolean;
    messages: boolean;
    reminders: boolean;
    promotions: boolean;
  };
  privacy: {
    profilePublic: boolean;
    showPhone: boolean;
    rideHistory: boolean;
  };
}

export interface UpdatePreferencesPayload {
  notifications?: Partial<UserPreferences['notifications']>;
  privacy?: Partial<UserPreferences['privacy']>;
}

export interface UserNotification {
  id: string;
  type: 'booking' | 'message' | 'reminder' | 'payment' | 'system';
  title: string;
  message: string;
  time: string;
  read: boolean;
  actionUrl?: string;
}

export interface CreateNotificationPayload {
  type: UserNotification['type'];
  title: string;
  message: string;
  actionUrl?: string;
}

