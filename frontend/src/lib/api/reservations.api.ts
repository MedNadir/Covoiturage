import { apiRequest } from './client';
import {
  resolvePassengerReservationReadModel,
  resolveWorkflowReadModel,
  type AcceptReservationResponse,
  type CancelReservationResponse,
  type CreateReservationPayload,
  type DriverPendingReservation,
  type DriverReservationRecord,
  type IdempotentRequestOptions,
  type PassengerPayableReservation,
  type PassengerReservationRecord,
  type PassengerReservationRecordRaw,
  type RejectReservationResponse,
  type RemainingSeatsResponse,
  type ReservationByIdResponse,
  type ReservationWorkflowResponse,
  type ReservationWorkflowResponseRaw,
} from './reservations.types';

export type {
  AcceptReservationResponse,
  CancelReservationResponse,
  CreateReservationPayload,
  DriverPendingReservation,
  DriverReservationRecord,
  IdempotentRequestOptions,
  PassengerPayableReservation,
  PassengerReservationRecord,
  RejectReservationResponse,
  RemainingSeatsResponse,
  ReservationByIdResponse,
  ReservationDisplayState,
  ReservationNextAction,
  ReservationPaymentStatus,
  ReservationPrimaryAction,
  ReservationStatus,
  ReservationWorkflowResponse,
} from './reservations.types';

function getCsrfToken(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * reservationsApi
 *
 * Rôle : façade typée pour tous les endpoints `/reservations/*`.
 * - `create` génère et envoie un header `X-Idempotency-Key` (UUID v4)
 *   afin de garantir l'idempotence côté backend (anti-double-clic).
 * - `cancel/accept/reject` sont des transitions d'état pilotées par
 *   le backend (le frontend ne maintient pas la machine à états).
 */
export const reservationsApi = {
  getRemainingSeats(tripId: string) {
    return apiRequest<RemainingSeatsResponse>(`/reservations/${tripId}/seats`);
  },

  getDriverPending() {
    return apiRequest<DriverPendingReservation[]>('/reservations/driver/pending');
  },

  getDriverReservations() {
    return apiRequest<DriverReservationRecord[]>('/reservations/driver');
  },

  getMine() {
    return apiRequest<PassengerReservationRecordRaw[]>(
      '/reservations/me',
    ).then((items) => items.map(resolvePassengerReservationReadModel));
  },

  getMyPayable() {
    return apiRequest<PassengerPayableReservation[]>('/reservations/me/payable');
  },

  getById(reservationId: string) {
    return apiRequest<ReservationByIdResponse>(`/reservations/${reservationId}`);
  },

  getMyReservationForTrip(
    tripId: string,
    options?: { bypassCache?: boolean },
  ) {
    return apiRequest<ReservationWorkflowResponseRaw>(
      `/reservations/trips/${tripId}/me`,
      {
        bypassCache: options?.bypassCache,
      },
    ).then(resolveWorkflowReadModel);
  },

  getWorkflowByReservationId(reservationId: string) {
    return apiRequest<ReservationWorkflowResponseRaw>(
      `/reservations/${reservationId}/workflow`,
    ).then(resolveWorkflowReadModel);
  },

  createReservation(
    tripId: string,
    payload: CreateReservationPayload,
    options?: IdempotentRequestOptions,
  ): Promise<ReservationWorkflowResponse> {
    return apiRequest<ReservationWorkflowResponseRaw>('/reservations', {
      method: 'POST',
      body: {
        tripId,
        seats: payload.seats,
      },
      useIdempotencyKey: true,
      idempotencyKey: options?.idempotencyKey,
    }).then(resolveWorkflowReadModel);
  },

  cancelReservation(reservationId: string) {
    return apiRequest<CancelReservationResponse>(`/reservations/${reservationId}`, {
      method: 'DELETE',
    });
  },

  acceptReservation(reservationId: string) {
    const csrfToken = getCsrfToken();
    return apiRequest<AcceptReservationResponse>(`/reservations/${reservationId}/accept`, {
      method: 'PATCH',
      headers: {
        'X-CSRF-Token': csrfToken || '',
      },
    });
  },

  rejectReservation(reservationId: string) {
    const csrfToken = getCsrfToken();
    return apiRequest<RejectReservationResponse>(`/reservations/${reservationId}/reject`, {
      method: 'PATCH',
      headers: {
        'X-CSRF-Token': csrfToken || '',
      },
    });
  },
};
