import { PaymentStatus, ReservationStatus } from '@prisma/client';
import { AppErrorCode } from '../common/errors/app-error-codes';
import type {
  ReservationDisplayState,
  ReservationPaymentStatus,
  ReservationPrimaryAction,
  ReservationWorkflowResponse,
  ReservationWorkflowStatus,
} from './reservation.types';

type ReservationWithPaymentInput = {
  id: string;
  status: ReservationStatus;
  expiresAt: Date | null;
  payment: { status: PaymentStatus } | null;
};

export class ReservationWorkflowBuilder {
  static buildWorkflowResponse(input: {
    reservation: ReservationWithPaymentInput;
    remainingSeats: number;
    acceptedPaymentPendingStatus: ReservationStatus;
  }): ReservationWorkflowResponse {
    const paymentStatus = this.mapPaymentStatus(input.reservation.payment?.status ?? null);
    const reservationStatus = this.mapReservationStatus(
      input.reservation.status,
      paymentStatus,
      input.acceptedPaymentPendingStatus,
    );
    const canPay = this.resolveCanPay(reservationStatus, paymentStatus);
    const canRetry = this.resolveCanRetry(reservationStatus, paymentStatus);
    const canCancel = this.resolveCanCancel(reservationStatus);
    const nextAction = this.resolveNextAction({
      canPay,
      canRetry,
      reservationStatus,
      paymentStatus,
    });
    const errorCode = this.resolveWorkflowErrorCode({
      reservationStatus,
      paymentStatus,
    });
    const displayState = this.resolveDisplayState({
      reservationStatus,
      paymentStatus,
    });
    const primaryAction = this.resolvePrimaryAction({
      reservationStatus,
      paymentStatus,
      canPay,
      canRetry,
    });
    const blockedMessage = this.resolveBlockedMessage({
      reservationStatus,
      paymentStatus,
    });

    return {
      reservation: {
        id: input.reservation.id,
        status: reservationStatus,
        paymentStatus,
      },
      reservationStatus,
      paymentStatus,
      canPay,
      canCancel,
      canRetry,
      expiresAt: input.reservation.expiresAt
        ? input.reservation.expiresAt.toISOString()
        : null,
      remainingSeats: input.remainingSeats,
      nextAction,
      errorCode,
      message: this.resolveMessage(reservationStatus),
      displayState,
      primaryAction,
      blockedMessage,
    };
  }

  static resolveDisplayState(input: {
    reservationStatus: ReservationWorkflowStatus | 'NONE';
    paymentStatus: ReservationPaymentStatus;
  }): ReservationDisplayState {
    const { reservationStatus, paymentStatus } = input;
    if (reservationStatus === 'PAID' || paymentStatus === 'PAID') return 'paid';
    if (reservationStatus === 'EXPIRED') return 'expired';
    if (reservationStatus === 'DECLINED') return 'declined';
    if (reservationStatus === 'CANCELLED') return 'cancelled';
    if (paymentStatus === 'PROCESSING') return 'processing';
    if (paymentStatus === 'REQUIRES_ACTION') return 'requires_action';
    if (reservationStatus === 'ACCEPTED') {
      if (paymentStatus === 'UNPAID' || paymentStatus === 'FAILED') {
        return 'payable';
      }
      return 'accepted';
    }
    if (reservationStatus === 'PENDING') return 'pending';
    return 'idle';
  }

  static resolvePrimaryAction(input: {
    reservationStatus: ReservationWorkflowStatus | 'NONE';
    paymentStatus: ReservationPaymentStatus;
    canPay: boolean;
    canRetry: boolean;
  }): ReservationPrimaryAction {
    const { reservationStatus, paymentStatus, canPay, canRetry } = input;
    if (reservationStatus === 'PAID' || paymentStatus === 'PAID') {
      return 'view_confirmation';
    }
    if (
      reservationStatus === 'EXPIRED' ||
      reservationStatus === 'DECLINED' ||
      reservationStatus === 'CANCELLED'
    ) {
      return 'create_reservation';
    }
    if (paymentStatus === 'REQUIRES_ACTION') return 'continue_payment';
    if (paymentStatus === 'PROCESSING') return 'verify_payment';
    if (reservationStatus === 'ACCEPTED') {
      if (paymentStatus === 'FAILED' || canRetry) return 'retry_payment';
      if (canPay) return 'go_to_payment';
      return 'none';
    }
    if (reservationStatus === 'NONE') return 'create_reservation';
    return 'none';
  }

  static resolveBlockedMessage(input: {
    reservationStatus: ReservationWorkflowStatus | 'NONE';
    paymentStatus: ReservationPaymentStatus;
  }): string | null {
    const { reservationStatus, paymentStatus } = input;
    if (reservationStatus === 'PAID' || paymentStatus === 'PAID') {
      return 'Reservation deja confirmee et payee';
    }
    if (reservationStatus === 'EXPIRED') {
      return 'Reservation expiree, vous pouvez envoyer une nouvelle demande';
    }
    if (reservationStatus === 'DECLINED') {
      return 'Demande refusee, vous pouvez envoyer une nouvelle demande';
    }
    if (reservationStatus === 'CANCELLED') {
      return 'Reservation annulee, vous pouvez envoyer une nouvelle demande';
    }
    if (paymentStatus === 'PROCESSING') {
      return 'Paiement en cours de verification';
    }
    if (reservationStatus === 'PENDING') {
      return 'En attente de la reponse du conducteur';
    }
    return null;
  }

  static mapReservationStatus(
    status: ReservationStatus,
    _paymentStatus: ReservationPaymentStatus,
    acceptedPaymentPendingStatus: ReservationStatus,
  ): ReservationWorkflowStatus {
    if (status === ReservationStatus.CONFIRMED) {
      return 'PAID';
    }

    if (status === ReservationStatus.REJECTED) {
      return 'DECLINED';
    }

    if (status === ReservationStatus.CANCELLED) {
      return 'CANCELLED';
    }

    if (status === ReservationStatus.EXPIRED) {
      return 'EXPIRED';
    }

    if (status === acceptedPaymentPendingStatus) {
      return 'ACCEPTED';
    }

    return status as ReservationWorkflowStatus;
  }

  static mapPaymentStatus(status: PaymentStatus | null): ReservationPaymentStatus {
    if (!status) return 'UNPAID';
    if (status === PaymentStatus.succeeded) return 'PAID';
    if (status === PaymentStatus.pending) return 'UNPAID';
    if (status === PaymentStatus.processing) return 'PROCESSING';
    if (status === PaymentStatus.requires_action) return 'REQUIRES_ACTION';
    if (status === PaymentStatus.failed) return 'FAILED';
    if (status === PaymentStatus.cancelled) return 'CANCELLED';
    return 'NOT_APPLICABLE';
  }

  /**
   * Adaptateur API (compatibilité legacy): l'état interne
   * ACCEPTED_PAYMENT_PENDING est exposé aux clients sous la valeur
   * historique ReservationStatus.ACCEPTED.
   *
   * IMPORTANT: ACCEPTED n'est JAMAIS stocké en base. C'est le seul endroit
   * qui l'émet, et uniquement dans les DTO de réponse HTTP. Toute nouvelle
   * écriture métier doit utiliser ACCEPTED_PAYMENT_PENDING.
   */
  static mapReservationStatusForApi(
    status: ReservationStatus,
    acceptedPaymentPendingStatus: ReservationStatus,
  ): ReservationStatus {
    if (status === acceptedPaymentPendingStatus) {
      return ReservationStatus.ACCEPTED;
    }

    return status;
  }

  static resolveNextAction(input: {
    canPay: boolean;
    canRetry: boolean;
    reservationStatus: ReservationWorkflowStatus;
    paymentStatus: ReservationPaymentStatus;
  }): 'PAY' | 'WAIT' | 'NONE' {
    if (input.canPay || input.canRetry) return 'PAY';
    if (
      input.reservationStatus === 'PENDING' ||
      input.paymentStatus === 'PROCESSING'
    ) {
      return 'WAIT';
    }
    return 'NONE';
  }

  static resolveCanPay(
    reservationStatus: ReservationWorkflowStatus,
    paymentStatus: ReservationPaymentStatus,
  ): boolean {
    return (
      reservationStatus === 'ACCEPTED' &&
      paymentStatus !== 'PAID' &&
      paymentStatus !== 'PROCESSING' &&
      paymentStatus !== 'REQUIRES_ACTION'
    );
  }

  static resolveCanRetry(
    reservationStatus: ReservationWorkflowStatus,
    paymentStatus: ReservationPaymentStatus,
  ): boolean {
    if (reservationStatus !== 'ACCEPTED') {
      return false;
    }

    return (
      paymentStatus === 'FAILED' ||
      paymentStatus === 'REQUIRES_ACTION' ||
      paymentStatus === 'PROCESSING'
    );
  }

  static resolveCanCancel(status: ReservationWorkflowStatus): boolean {
    return status === 'PENDING' || status === 'ACCEPTED';
  }

  static resolveWorkflowErrorCode(input: {
    reservationStatus: ReservationWorkflowStatus;
    paymentStatus: ReservationPaymentStatus;
  }): AppErrorCode | null {
    if (input.reservationStatus === 'PAID') {
      return AppErrorCode.PAYMENT_ALREADY_CONFIRMED;
    }
    if (input.reservationStatus === 'EXPIRED') {
      return AppErrorCode.RESERVATION_EXPIRED;
    }
    if (
      input.reservationStatus === 'DECLINED' ||
      input.reservationStatus === 'CANCELLED'
    ) {
      return AppErrorCode.RESERVATION_NOT_PAYABLE;
    }
    if (input.paymentStatus === 'FAILED') {
      return AppErrorCode.PAYMENT_FAILED;
    }
    return null;
  }

  static resolveMessage(status: ReservationWorkflowStatus): string {
    if (status === 'PENDING') {
      return 'Demande envoyee, en attente de la reponse du conducteur';
    }

    if (status === 'ACCEPTED') {
      return 'Demande acceptee, paiement disponible';
    }

    if (status === 'PAID') {
      return 'Reservation deja confirmee et payee';
    }

    if (status === 'DECLINED') {
      return 'Demande refusee, vous pouvez envoyer une nouvelle demande';
    }

    if (status === 'EXPIRED') {
      return 'Reservation expiree, vous pouvez envoyer une nouvelle demande';
    }

    return 'Reservation annulee, vous pouvez envoyer une nouvelle demande';
  }
}
