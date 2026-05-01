import { Loader2, User } from 'lucide-react';
import type { RefObject } from 'react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { BookingStatusMessage } from './BookingStatusMessage';
import type { BookingPaymentView } from './booking.types';

type BookingStepPaymentProps = {
  cardElementId: string;
  cardContainerRef: RefObject<HTMLDivElement | null>;
  cardholderName: string;
  onCardholderNameChange: (name: string) => void;
  totalPrice: number;
  paymentView: BookingPaymentView;
  reservationMessage?: string;
  confirmRetryMessage: string | null;
  showRetryButton: boolean;
  isRetrying: boolean;
  isSubmitting: boolean;
  isProcessingPayment: boolean;
  onRetryConfirmation: () => void;
  showPrimaryCta: boolean;
  canSubmitPayment: boolean;
  isProcessing: boolean;
  paymentActionLabel: string;
  onPay: () => void;
};

/**
 * BookingStepPayment
 *
 * Rôle :
 *   Étape paiement : monte le `CardElement` Stripe et déclenche la
 *   confirmation côté Stripe.js. Le rendu est désactivé tant que la
 *   carte n'est pas valide (`canSubmitPayment`).
 *
 * Sécurité :
 *   - Aucune donnée carte ne quitte l'iframe Stripe : le frontend ne
 *     manipule jamais le PAN, juste le `clientSecret` du PaymentIntent.
 */
export function BookingStepPayment({
  cardElementId,
  cardContainerRef,
  cardholderName,
  onCardholderNameChange,
  totalPrice,
  paymentView,
  reservationMessage,
  confirmRetryMessage,
  showRetryButton,
  isRetrying,
  isSubmitting,
  isProcessingPayment,
  onRetryConfirmation,
  showPrimaryCta,
  canSubmitPayment,
  isProcessing,
  paymentActionLabel,
  onPay,
}: BookingStepPaymentProps) {
  return (
    <div className="space-y-6">
      <div>
        <Label htmlFor="card-name" className="mb-2 block text-foreground">
          Nom du titulaire
        </Label>
        <div className="relative">
          <User className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 transform text-muted-foreground" />
          <Input
            id="card-name"
            placeholder="JEAN DUPONT"
            value={cardholderName}
            onChange={(event) =>
              onCardholderNameChange(event.target.value.toUpperCase())
            }
            className="pl-10"
          />
        </div>
      </div>

      <div>
        <Label htmlFor={cardElementId} className="mb-2 block text-foreground">
          Informations de carte
        </Label>
        <div
          id={cardElementId}
          ref={cardContainerRef}
          className="rounded-lg border border-border bg-card p-3 text-foreground"
          style={{ minHeight: '48px' }}
        />
      </div>

      <Card className="border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950/20">
        <p className="text-sm text-blue-900 dark:text-blue-100">
          🔒 Vos informations de paiement sont sécurisées et cryptées par Stripe
        </p>
      </Card>

      <Card className="border-border bg-muted/50 p-4">
        <div className="flex items-center justify-between">
          <span className="text-foreground">Montant à payer</span>
          <span className="text-xl font-bold text-green-600">{totalPrice}$</span>
        </div>
      </Card>

      <BookingStatusMessage
        paymentView={paymentView}
        reservationMessage={reservationMessage}
        confirmRetryMessage={confirmRetryMessage}
        showRetryButton={showRetryButton}
        isRetrying={isRetrying}
        isSubmitting={isSubmitting}
        isProcessingPayment={isProcessingPayment}
        onRetryConfirmation={onRetryConfirmation}
      />

      {showPrimaryCta && (
        <Button
          onClick={onPay}
          disabled={!canSubmitPayment}
          className="h-12 w-full bg-green-600 text-white hover:bg-green-700"
        >
          {isProcessing ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Traitement en cours...
            </>
          ) : (
            paymentActionLabel
          )}
        </Button>
      )}
    </div>
  );
}
