import { Injectable } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { ReservationWorkflowBuilder } from './reservation-workflow.builder';
import type {
  DriverReservationWithPassengerTripAndPayment,
  PassengerPayableReservation,
  PassengerReservationWithTripAndPayment,
  ReservationWithPayment,
  ReservationWorkflowResponse,
} from './reservation.types';
import { ACCEPTED_PAYMENT_PENDING_STATUS } from './reservation.types';

@Injectable()
export class ReservationReadModelService {
  buildEmptyWorkflowResponse(remainingSeats: number): ReservationWorkflowResponse {
    return {
      reservation: null,
      reservationStatus: 'NONE',
      paymentStatus: 'NOT_APPLICABLE',
      canPay: false,
      canCancel: false,
      canRetry: false,
      expiresAt: null,
      remainingSeats,
      nextAction: 'NONE',
      errorCode: null,
      message: 'Aucune demande active pour ce trajet',
      displayState: 'idle',
      primaryAction: 'create_reservation',
      blockedMessage: null,
    };
  }

  buildWorkflowResponse(
    reservation: ReservationWithPayment,
    remainingSeats: number,
  ): ReservationWorkflowResponse {
    return ReservationWorkflowBuilder.buildWorkflowResponse({
      reservation: {
        id: reservation.id,
        status: reservation.status,
        expiresAt: reservation.expiresAt,
        payment: reservation.payment,
      },
      remainingSeats,
      acceptedPaymentPendingStatus: ACCEPTED_PAYMENT_PENDING_STATUS,
    });
  }

  buildReservationForPassengerResponse(
    reservation: {
      id: string;
      expiresAt: Date | null;
    },
    normalizedStatus: ReservationStatus,
  ): {
    id: string;
    status: ReservationStatus;
    expiresAt: string | null;
  } {
    return {
      id: reservation.id,
      status: this.mapReservationStatusForApi(normalizedStatus),
      expiresAt:
        normalizedStatus === ReservationStatus.EXPIRED
          ? null
          : reservation.expiresAt
            ? reservation.expiresAt.toISOString()
            : null,
    };
  }

  mapPayableReservation(
    record: PassengerPayableReservation,
  ): PassengerPayableReservation {
    return {
      ...record,
      status: this.mapReservationStatusForApi(record.status),
    };
  }

  mapPassengerReservation(
    record: PassengerReservationWithTripAndPayment,
  ): PassengerReservationWithTripAndPayment {
    const paymentStatus = ReservationWorkflowBuilder.mapPaymentStatus(
      record.payment?.status ?? null,
    );
    const reservationStatus = ReservationWorkflowBuilder.mapReservationStatus(
      record.status,
      paymentStatus,
      ACCEPTED_PAYMENT_PENDING_STATUS,
    );

    return {
      ...record,
      status: this.mapReservationStatusForApi(record.status),
      displayState: ReservationWorkflowBuilder.resolveDisplayState({
        reservationStatus,
        paymentStatus,
      }),
    };
  }

  mapDriverReservation(
    record: DriverReservationWithPassengerTripAndPayment,
  ): DriverReservationWithPassengerTripAndPayment {
    return {
      ...record,
      status: this.mapReservationStatusForApi(record.status),
    };
  }

  mapReservationStatusForApi(status: ReservationStatus): ReservationStatus {
    return ReservationWorkflowBuilder.mapReservationStatusForApi(
      status,
      ACCEPTED_PAYMENT_PENDING_STATUS,
    );
  }
}
