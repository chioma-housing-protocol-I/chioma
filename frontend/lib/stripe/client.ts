import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { env } from '@/lib/env';

/**
 * Memoized Stripe.js instance bound to the configured publishable key.
 *
 * Stripe.js is loaded once per session; callers pass the memoized promise
 * straight to an <Elements> provider.
 */
let stripePromise: Promise<Stripe | null> | null = null;

/**
 * Returns the shared Stripe.js loader, or `null` when
 * `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is not configured so callers can show
 * a "card payments unavailable" state instead of throwing at runtime.
 */
export function getStripe(): Promise<Stripe | null> | null {
  const publishableKey = env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

  if (!publishableKey) {
    return null;
  }

  if (!stripePromise) {
    stripePromise = loadStripe(publishableKey);
  }

  return stripePromise;
}
