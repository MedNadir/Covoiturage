import { UserRole } from './types';
import { apiRequest } from './client';
import {
  AdminPaginationParams,
  buildPaginationSuffix,
} from './admin-pagination';

export type AdminDashboardStats = {
  totalUsers: number;
  totalTrips: number;
  totalReservations: number;
  totalPayments: number;
  activeTrips: number;
  pendingReservations: number;
  succeededPayments: number;
};

export type AdminUserListItem = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
};

export type AdminTripListItem = {
  id: string;
  status: 'ACTIVE' | 'CANCELLED' | 'COMPLETED';
  departureTime: string;
  totalSeats: number | null;
  bookedSeats: number;
  availableSeats: number;
  departureLabel: string;
  destinationLabel: string;
  createdAt: string;
  driver: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
  };
};

export type AdminReservationListItem = {
  id: string;
  status:
    | 'PENDING'
    | 'ACCEPTED'
    | 'ACCEPTED_PAYMENT_PENDING'
    | 'CONFIRMED'
    | 'REJECTED'
    | 'EXPIRED'
    | 'CANCELLED';
  seatsReserved: number;
  expiresAt: string | null;
  createdAt: string;
  passenger: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
  };
  trip: {
    id: string;
    departureLabel: string;
    destinationLabel: string;
    departureTime: string;
    driver: {
      id: string;
      firstName: string | null;
      lastName: string | null;
      email: string;
    };
  };
  payment: {
    id: string;
    status: string;
    amount: number;
    currency: string;
  } | null;
};

export type AdminPaymentListItem = {
  id: string;
  status: string;
  amount: number;
  currency: string;
  paymentIntentId: string;
  reservationId: string | null;
  tripId: string;
  createdAt: string;
  updatedAt: string;
  payer: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
  };
};

export type AdminPaymentDetails = AdminPaymentListItem & {
  method: string;
  failureReason: string | null;
  refundId: string | null;
  refundReason: string | null;
  refundedAt: string | null;
  reservation: {
    id: string;
    status: string;
    seatsReserved: number;
  } | null;
  trip: {
    id: string;
    status: string;
    departureLabel: string;
    destinationLabel: string;
    departureTime: string;
  };
};

export type AdminDiagnosticsResponse = {
  generatedAt: string;
  sections: {
    paymentsSucceededReservationNotConfirmed: { count: number; items: Array<Record<string, unknown>> };
    cancelledReservationWithInFlightPayment: { count: number; items: Array<Record<string, unknown>> };
    expiredSeatHoldsStillActive: { count: number; items: Array<Record<string, unknown>> };
    tripInventoryInconsistencies: { count: number; items: Array<Record<string, unknown>> };
    conversationStatusMismatches: { count: number; items: Array<Record<string, unknown>> };
  };
};

export type AdminNotificationListItem = {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  actionUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminMessageConversationListItem = {
  id: string;
  reservationId: string;
  tripId: string;
  driverId: string;
  passengerId: string;
  status: 'OPEN' | 'CLOSED';
  lastMessage: {
    id: string;
    senderId: string;
    content: string;
    createdAt: string;
  } | null;
  updatedAt: string;
};

export type AdminMessageConversationDetails = {
  id: string;
  reservationId: string;
  tripId: string;
  driverId: string;
  passengerId: string;
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  messages: Array<{
    id: string;
    senderId: string;
    content: string;
    type: 'TEXT';
    readAt: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
};

export const adminApi = {
  getDashboard() {
    return apiRequest<AdminDashboardStats>('/admin/dashboard');
  },

  listUsers(query?: string, pagination?: AdminPaginationParams) {
    const params = new URLSearchParams();
    if (query?.trim()) {
      params.set('q', query.trim());
    }
    if (pagination?.page) {
      params.set('page', String(pagination.page));
    }
    if (pagination?.limit) {
      params.set('limit', String(pagination.limit));
    }
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return apiRequest<AdminUserListItem[]>(`/admin/users${suffix}`);
  },

  updateUserStatus(userId: string, isActive: boolean) {
    return apiRequest<AdminUserListItem>(`/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: { isActive },
    });
  },

  updateUserRole(userId: string, role: UserRole) {
    return apiRequest<AdminUserListItem>(`/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: { role },
    });
  },

  listTrips(pagination?: AdminPaginationParams) {
    const suffix = buildPaginationSuffix(pagination);
    return apiRequest<AdminTripListItem[]>(`/admin/trips${suffix}`);
  },

  listReservations(pagination?: AdminPaginationParams) {
    const suffix = buildPaginationSuffix(pagination);
    return apiRequest<AdminReservationListItem[]>(`/admin/reservations${suffix}`);
  },

  listPayments(status?: string, pagination?: AdminPaginationParams) {
    const params = new URLSearchParams();
    if (status?.trim()) {
      params.set('status', status.trim());
    }
    if (pagination?.page) {
      params.set('page', String(pagination.page));
    }
    if (pagination?.limit) {
      params.set('limit', String(pagination.limit));
    }
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return apiRequest<AdminPaymentListItem[]>(`/admin/payments${suffix}`);
  },

  getPaymentById(paymentId: string) {
    return apiRequest<AdminPaymentDetails>(`/admin/payments/${paymentId}`);
  },

  reconcilePayment(paymentId: string) {
    return apiRequest<{
      result: { outcome: string; paymentStatus?: string; reservationStatus?: string | null };
      payment: AdminPaymentDetails;
    }>(`/admin/payments/${paymentId}/reconcile`, {
      method: 'POST',
    });
  },

  getDiagnostics(limit?: number) {
    const suffix = limit ? `?limit=${limit}` : '';
    return apiRequest<AdminDiagnosticsResponse>(`/admin/diagnostics${suffix}`);
  },

  listNotifications(filters?: {
    type?: string;
    read?: boolean;
    userId?: string;
  }) {
    const params = new URLSearchParams();
    if (filters?.type?.trim()) {
      params.set('type', filters.type.trim());
    }
    if (typeof filters?.read === 'boolean') {
      params.set('read', String(filters.read));
    }
    if (filters?.userId?.trim()) {
      params.set('userId', filters.userId.trim());
    }
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return apiRequest<AdminNotificationListItem[]>(`/admin/notifications${suffix}`);
  },

  getNotificationById(notificationId: string) {
    return apiRequest<AdminNotificationListItem>(`/admin/notifications/${notificationId}`);
  },

  listMessageConversations(pagination?: AdminPaginationParams) {
    const suffix = buildPaginationSuffix(pagination);
    return apiRequest<AdminMessageConversationListItem[]>(
      `/admin/messages/conversations${suffix}`,
    );
  },

  getMessageConversationById(conversationId: string) {
    return apiRequest<AdminMessageConversationDetails>(
      `/admin/messages/conversations/${conversationId}`,
    );
  },
};
