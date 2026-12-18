'use client';

import React, { useMemo, useState } from 'react';
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from '@stripe/react-stripe-js';
import type { StripeElementsOptions } from '@stripe/stripe-js';
import { AlertCircle, Loader2, Lock } from 'lucide-react';
import { getStripe } from '@/lib/stripe/client';
import { formatCurrency } from '@/lib/utils/format';

export interface StripeCardFormProps {
  /** Client secret returned by the backend when the PaymentIntent was created. */
  clientSecret: string;
  /** Amount being charged — shown in the summary and on the pay button. */
  amount: number;
  /** ISO currency code, e.g. `USD`. */
  currency?: string;
  /** Where Stripe redirects for payment methods that require a redirect. */
  returnUrl: string;
  /** Called once Stripe reports the payment as succeeded or processing. */
  onSuccess: (paymentIntentId: string) => void | Promise<void>;
  /** Called with a user-facing message when card confirmation fails. */
  onError?: (message: string) => void;
}

interface PaymentElementFormProps {
  amount: number;
  currency: string;
  returnUrl: string;
  onSuccess: (paymentIntentId: string) => void | Promise<void>;
  onError?: (message: string) => void;
}

function PaymentElementForm({
  amount,
  currency,
  returnUrl,
  onSuccess,
  onError,
}: PaymentElementFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!stripe || !elements) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: returnUrl },
        redirect: 'if_required',
      });

      if (error) {
        const message = error.message ?? 'Your card could not be processed.';
        setErrorMessage(message);
        onError?.(message);
        return;
      }

      // With `redirect: 'if_required'` no redirect happens for cards, so a
      // PaymentIntent is always returned here.
      if (
        paymentIntent &&
        (paymentIntent.status === 'succeeded' ||
          paymentIntent.status === 'processing')
      ) {
        await onSuccess(paymentIntent.id);
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Payment failed. Please try again.';
      setErrorMessage(message);
      onError?.(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <PaymentElement />

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800/40 dark:bg-red-900/20 dark:text-red-300">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-700">
        <div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Total</p>
          <p className="text-lg font-black text-neutral-900 dark:text-white">
            {formatCurrency(amount, currency)}
          </p>
        </div>
        <button
          type="submit"
          disabled={!stripe || isSubmitting}
          className="flex items-center gap-2 rounded-xl bg-brand-blue px-6 py-2.5 font-bold text-white shadow-md transition-colors hover:bg-blue-700 disabled:opacity-50"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Processing...
            </>
          ) : (
            <>
              <Lock size={18} />
              Pay {formatCurrency(amount, currency)}
            </>
          )}
        </button>
      </div>
    </form>
  );
}

/**
 * PCI-compliant card entry form backed by Stripe Elements.
 *
 * Card data is collected and tokenized by Stripe in an isolated iframe, so it
 * never touches this application's DOM or servers.
 */
export function StripeCardForm({
  clientSecret,
  amount,
  currency = 'USD',
  returnUrl,
  onSuccess,
  onError,
}: StripeCardFormProps) {
  const stripePromise = useMemo(() => getStripe(), []);
  const options: StripeElementsOptions = useMemo(
    () => ({ clientSecret, appearance: { theme: 'stripe' } }),
    [clientSecret],
  );

  if (!stripePromise) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800/30 dark:bg-amber-900/20 dark:text-amber-300">
        Card payments are not configured. Set{' '}
        <code className="font-mono">NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY</code> to
        enable them.
      </div>
    );
  }

  return (
    <Elements stripe={stripePromise} options={options}>
      <PaymentElementForm
        amount={amount}
        currency={currency}
        returnUrl={returnUrl}
        onSuccess={onSuccess}
        onError={onError}
      />
    </Elements>
  );
}
