import type {
  BookingWorkflowDto,
  ReservationDisplayState,
  ReservationPrimaryAction,
} from '../reservation.types';

export type ReservationWorkflowResponseDto = BookingWorkflowDto & {
  displayState?: ReservationDisplayState;
  primaryAction?: ReservationPrimaryAction;
  blockedMessage?: string | null;
};

