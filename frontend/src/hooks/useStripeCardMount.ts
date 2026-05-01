import { type Stripe, type StripeCardElement, type StripeElements } from '@stripe/stripe-js';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { toast } from 'sonner@2.0.3';
import { getStripePromise } from '../lib/stripe';

type UseStripeCardMountInput = {
  step: 'summary' | 'payment-method' | 'payment-form' | 'confirmation';
  paymentMethod: 'card' | 'apple-pay' | 'google-pay' | 'wallet' | null;
};

export function useStripeCardMount(input: UseStripeCardMountInput): {
  stripe: Stripe | null;
  elements: StripeElements | null;
  cardElement: StripeCardElement | null;
  stripeReady: boolean;
  cardContainerRef: RefObject<HTMLDivElement | null>;
  unmountCardElement: (target: StripeCardElement | null) => void;
} {
  const [stripe, setStripe] = useState<Stripe | null>(null);
  const [elements, setElements] = useState<StripeElements | null>(null);
  const [cardElement, setCardElement] = useState<StripeCardElement | null>(null);
  const [stripeReady, setStripeReady] = useState(false);

  const cardMountedRef = useRef(false);
  const cardContainerRef = useRef<HTMLDivElement | null>(null);

  const unmountCardElement = useCallback((target: StripeCardElement | null) => {
    if (!target || !cardMountedRef.current) {
      return;
    }

    try {
      target.unmount();
    } catch (error) {
      console.warn('CardElement unmount failed:', error);
    } finally {
      cardMountedRef.current = false;
    }
  }, []);

  useEffect(() => {
    let isActive = true;

    async function initStripe() {
      try {
        const stripeInstance = await getStripePromise();

        if (!isActive || !stripeInstance) {
          return;
        }

        const elementsInstance = stripeInstance.elements();

        const card = elementsInstance.create('card', {
          hidePostalCode: true,
          style: {
            base: {
              fontSize: '16px',
              color: '#111827',
              '::placeholder': {
                color: '#6b7280',
              },
            },
            invalid: {
              color: '#dc2626',
            },
          },
        });

        setStripe(stripeInstance);
        setElements(elementsInstance);
        setCardElement(card);
        setStripeReady(true);
      } catch (error) {
        console.error('Stripe initialization failed:', error);
        setStripeReady(false);
        toast.error('Stripe non configuré correctement');
      }
    }

    void initStripe();

    return () => {
      isActive = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (!cardElement) {
      return;
    }

    const shouldMount = input.step === 'payment-form' && input.paymentMethod === 'card';

    if (shouldMount && cardContainerRef.current && !cardMountedRef.current) {
      try {
        cardElement.mount(cardContainerRef.current);
        cardMountedRef.current = true;
      } catch (error) {
        console.warn('CardElement mount failed:', error);
      }
    }

    if (!shouldMount) {
      unmountCardElement(cardElement);
    }

    return () => {
      unmountCardElement(cardElement);
    };
  }, [cardElement, input.paymentMethod, input.step, unmountCardElement]);

  return {
    stripe,
    elements,
    cardElement,
    stripeReady,
    cardContainerRef,
    unmountCardElement,
  };
}
