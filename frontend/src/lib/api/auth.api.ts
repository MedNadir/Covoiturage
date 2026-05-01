import { apiRequest } from './client';
import type {
  ApiUser,
  ForgotPasswordPayload,
  ForgotPasswordResponse,
  LoginPayload,
  RegisterPayload,
  ResetPasswordPayload,
  SessionAuthResponse,
} from './types';

export const authApi = {
  login(payload: LoginPayload) {
    return apiRequest<SessionAuthResponse>('/auth/login', {
      method: 'POST',
      body: payload,
    });
  },

  register(payload: RegisterPayload) {
    return apiRequest<SessionAuthResponse>('/auth/register', {
      method: 'POST',
      body: payload,
    });
  },

  refresh() {
    return apiRequest<{ success: true }>('/auth/refresh', {
      method: 'POST',
    });
  },

  logout() {
    return apiRequest<{ success: true; message?: string }>('/auth/logout', {
      method: 'POST',
      body: {},
    });
  },

  me() {
    return apiRequest<ApiUser>('/users/me');
  },

  getWsToken() {
    return apiRequest<{ token: string | null }>('/auth/ws-token');
  },

  forgotPassword(payload: ForgotPasswordPayload) {
    return apiRequest<ForgotPasswordResponse>('/auth/forgot-password', {
      method: 'POST',
      body: payload,
    });
  },

  resetPassword(payload: ResetPasswordPayload) {
    return apiRequest<{ success: true; message: string }>(
      '/auth/reset-password',
      {
        method: 'POST',
        body: payload,
      },
    );
  },
};

