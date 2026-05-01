import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { STRIPE_PUBLISHABLE_KEY } from './config';

let stripePromise: Promise<Stripe | null> | null = null;

export function getStripePromise(): Promise<Stripe | null> {
  const key = STRIPE_PUBLISHABLE_KEY;

  if (!key) {
    throw new Error(
      'VITE_STRIPE_PUBLISHABLE_KEY ou VITE_STRIPE_PUBLIC_KEY manquante',
    );
  }

  if (!stripePromise) {
    stripePromise = loadStripe(key);
  }

  return stripePromise;
}
