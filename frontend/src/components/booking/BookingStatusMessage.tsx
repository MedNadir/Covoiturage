import { Button } from '../ui/button';
import { Card } from '../ui/card';
import type { BookingPaymentView } from './booking.types';

type BookingStatusMessageProps = {
  paymentView: BookingPaymentView;
  reservationMessage?: string;
  confirmRetryMessage: string | null;
  showRetryButton: boolean;
  isRetrying: boolean;
  isSubmitting: boolean;
  isProcessingPayment: boolean;
  onRetryConfirmation: () => void;
};

function getToneCardClass(tone: BookingPaymentView['tone']): string {
  if (tone === 'success') {
    return 'border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-950/20';
  }
  if (tone === 'danger') {
    return 'border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/20';
  }
  return 'border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/20';
}

function getToneTextClass(tone: BookingPaymentView['tone']): string {
  if (tone === 'success') {
    return 'text-sm text-green-900 dark:text-green-100';
  }
  if (tone === 'danger') {
    return 'text-sm text-red-900 dark:text-red-100';
  }
  return 'text-sm text-amber-900 dark:text-amber-100';
}

export function BookingStatusMessage({
  paymentView,
  reservationMessage,
  confirmRetryMessage,
  showRetryButton,
  isRetrying,
  isSubmitting,
  isProcessingPayment,
  onRetryConfirmation,
}: BookingStatusMessageProps) {
  return (
    <Card className={getToneCardClass(paymentView.tone)}>
      <p className={getToneTextClass(paymentView.tone)}>{paymentView.message}</p>

      {reservationMessage && (
        <p className="mt-2 text-xs text-muted-foreground">{reservationMessage}</p>
      )}

      {paymentView.showRetryConfirmation && (
        <p className="text-sm text-amber-900 dark:text-amber-100">
          {confirmRetryMessage ??
            'Le paiement est en cours de validation. Vous pouvez réessayer.'}
        </p>
      )}

      {showRetryButton && (
        <Button
          onClick={onRetryConfirmation}
          disabled={isRetrying || isSubmitting || isProcessingPayment}
          variant="outline"
          className="mt-3 w-full"
        >
          {isRetrying ? 'Nouvelle tentative en cours...' : 'Réessayer la confirmation'}
        </Button>
      )}
    </Card>
  );
}
