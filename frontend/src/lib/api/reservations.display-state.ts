export type ReservationDisplayState =
  | 'idle'
  | 'pending'
  | 'accepted'
  | 'payable'
  | 'requires_action'
  | 'processing'
  | 'paid'
  | 'expired'
  | 'declined'
  | 'cancelled';

export type ReservationPrimaryAction =
  | 'none'
  | 'create_reservation'
  | 'go_to_payment'
  | 'continue_payment'
  | 'verify_payment'
  | 'retry_payment'
  | 'view_confirmation';

export const CLOSED_DISPLAY_STATES: ReservationDisplayState[] = [
  'declined',
  'expired',
  'cancelled',
];

export const PAYABLE_DISPLAY_STATES: ReservationDisplayState[] = [
  'accepted',
  'payable',
  'requires_action',
  'processing',
];

export function isClosedDisplayState(
  state: ReservationDisplayState,
): boolean {
  return CLOSED_DISPLAY_STATES.includes(state);
}

export function isPayableDisplayState(
  state: ReservationDisplayState,
): boolean {
  return PAYABLE_DISPLAY_STATES.includes(state);
}

export function isPendingDisplayState(
  state: ReservationDisplayState,
): boolean {
  return state === 'pending';
}

export function isPaidDisplayState(state: ReservationDisplayState): boolean {
  return state === 'paid';
}
