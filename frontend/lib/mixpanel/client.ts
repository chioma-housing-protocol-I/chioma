import mixpanel from 'mixpanel-browser';
import { env } from '@/lib/env';

let initialized = false;

/**
 * Lazily initializes the Mixpanel SDK exactly once per page load. No-ops
 * when `NEXT_PUBLIC_MIXPANEL_TOKEN` is unset (the default in local/dev/test)
 * so engineers never need a real project token to run the app, and never
 * touches `window` during SSR.
 */
function ensureInitialized(): boolean {
  if (initialized) return true;
  if (typeof window === 'undefined') return false;
  if (!env.NEXT_PUBLIC_MIXPANEL_TOKEN) return false;

  mixpanel.init(env.NEXT_PUBLIC_MIXPANEL_TOKEN, {
    autocapture: false,
    track_pageview: false,
    persistence: 'localStorage',
    ip: false,
    respect_dnt: true,
  });
  initialized = true;
  return true;
}

/** Returns the initialized Mixpanel instance, or null if tracking is disabled. */
export function getMixpanel(): typeof mixpanel | null {
  return ensureInitialized() ? mixpanel : null;
}

/** Test-only: clears the lazy-init guard so each test starts from a clean slate. */
export function __resetMixpanelClientForTests(): void {
  initialized = false;
}
