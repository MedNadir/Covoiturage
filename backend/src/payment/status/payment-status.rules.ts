import { PaymentStatus } from '@prisma/client';
import Stripe from 'stripe';

/**
 * Règles métier de transition de statut paiement.
 * Pures, testables, zéro dépendance Nest — utilisable depuis n'importe quel service.
 */

export function mapStripeStatusToPaymentStatus(
  status: Stripe.PaymentIntent.Status,
): PaymentStatus {
  switch (status) {
    case 'succeeded':
      return PaymentStatus.succeeded;
    case 'canceled':
      return PaymentStatus.cancelled;
    case 'requires_payment_method':
      return PaymentStatus.failed;
    case 'requires_confirmation':
      return PaymentStatus.pending;
    case 'processing':
      return PaymentStatus.processing;
    case 'requires_action':
      return PaymentStatus.requires_action;
    default:
      throw new Error(`Unsupported Stripe payment intent status: ${status}`);
  }
}

export function mapStripeStatusToPaymentStatusOrNull(
  status: Stripe.PaymentIntent.Status,
): PaymentStatus | null {
  try {
    return mapStripeStatusToPaymentStatus(status);
  } catch {
    return null;
  }
}

/**
 * Évite de régresser requires_action -> pending si Stripe renvoie un état intermédiaire.
 */
export function keepRequiresActionStable(
  current: PaymentStatus,
  next: PaymentStatus,
): PaymentStatus {
  if (
    current === PaymentStatus.requires_action &&
    next === PaymentStatus.pending
  ) {
    return PaymentStatus.requires_action;
  }
  return next;
}

/**
 * Machine à états: transitions autorisées.
 */
export function isAllowedPaymentStatusTransition(
  current: PaymentStatus,
  next: PaymentStatus,
): boolean {
  if (current === next) return true;
  if (current === PaymentStatus.refunded) return false;

  if (current === PaymentStatus.succeeded) {
    return next === PaymentStatus.refunding;
  }
  if (current === PaymentStatus.refunding) {
    return next === PaymentStatus.refunded;
  }
  if (
    current === PaymentStatus.cancelled ||
    current === PaymentStatus.failed
  ) {
    return false;
  }
  if (current === PaymentStatus.pending) {
    return (
      next === PaymentStatus.processing ||
      next === PaymentStatus.requires_action ||
      next === PaymentStatus.succeeded ||
      next === PaymentStatus.failed ||
      next === PaymentStatus.cancelled
    );
  }
  if (current === PaymentStatus.requires_action) {
    return (
      next === PaymentStatus.processing ||
      next === PaymentStatus.succeeded ||
      next === PaymentStatus.failed ||
      next === PaymentStatus.cancelled
    );
  }
  if (current === PaymentStatus.processing) {
    return (
      next === PaymentStatus.succeeded ||
      next === PaymentStatus.failed ||
      next === PaymentStatus.cancelled ||
      next === PaymentStatus.requires_action
    );
  }
  return false;
}

/**
 * Ordre de préséance pour résoudre les conflits quand deux events Stripe
 * ont le même timestamp — le plus "fort" gagne.
 */
export function paymentStatusRank(status: PaymentStatus): number {
  switch (status) {
    case PaymentStatus.pending:
      return 1;
    case PaymentStatus.requires_action:
      return 2;
    case PaymentStatus.processing:
      return 3;
    case PaymentStatus.failed:
      return 4;
    case PaymentStatus.cancelled:
      return 5;
    case PaymentStatus.succeeded:
      return 6;
    case PaymentStatus.refunding:
      return 7;
    case PaymentStatus.refunded:
      return 8;
    default:
      return 0;
  }
}

export const PAYMENT_TERMINAL_STATUSES: PaymentStatus[] = [
  PaymentStatus.succeeded,
  PaymentStatus.refunded,
  PaymentStatus.refunding,
  PaymentStatus.failed,
  PaymentStatus.cancelled,
];

export function isTerminalPaymentStatus(status: PaymentStatus): boolean {
  return PAYMENT_TERMINAL_STATUSES.includes(status);
}
