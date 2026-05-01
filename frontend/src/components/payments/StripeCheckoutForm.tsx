import { useState } from 'react';
import { PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { Button } from '../ui/button';

interface StripeCheckoutFormProps {
  returnUrl: string;
  onSucceeded: () => Promise<void>;
  onFailed: (message: string) => void;
}

export function StripeCheckoutForm({
  returnUrl,
  onSucceeded,
  onFailed,
}: StripeCheckoutFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!stripe || !elements || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: returnUrl },
      redirect: 'if_required',
    });

    const stripeStatus = result.paymentIntent?.status ?? null;

    if (result.error) {
      if (stripeStatus === 'succeeded') {
        await onSucceeded();
        setIsSubmitting(false);
        return;
      }
      const message = result.error.message || 'Paiement Stripe refuse';
      setErrorMessage(message);
      onFailed(message);
      setIsSubmitting(false);
      return;
    }

    if (result.paymentIntent?.status === 'succeeded') {
      await onSucceeded();
      setIsSubmitting(false);
      return;
    }

    const message =
      result.paymentIntent?.status === 'processing'
        ? 'Paiement en cours de traitement.'
        : result.paymentIntent?.status === 'requires_action'
          ? 'Action supplémentaire requise pour finaliser le paiement.'
        : 'Paiement en attente de confirmation.';

    setErrorMessage(message);
    onFailed(message);
    setIsSubmitting(false);
  };

  return (
    <div className="space-y-4">
      <PaymentElement />

      {errorMessage && <p className="text-xs text-red-600">{errorMessage}</p>}

      <Button
        type="button"
        onClick={() => void handleSubmit()}
        disabled={!stripe || !elements || isSubmitting}
        className="w-full bg-green-600 hover:bg-green-700"
      >
        {isSubmitting ? 'Paiement en cours...' : 'Payer maintenant'}
      </Button>
    </div>
  );
}

