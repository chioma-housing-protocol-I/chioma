import { getMixpanel } from './client';
import type { MixpanelEventProps, MixpanelUserProps } from './types';

export type { MixpanelEventProps, MixpanelUserProps };

/**
 * Fire-and-forget event track. Safe to call unconditionally: no-ops
 * silently when Mixpanel isn't configured (missing token, SSR, Do Not
 * Track) or if the SDK throws, since analytics must never break the app.
 */
export function trackEvent(
  eventName: string,
  props: MixpanelEventProps = {},
): void {
  try {
    getMixpanel()?.track(eventName, props);
  } catch {
    // Analytics must never break the app.
  }
}

/** Associates subsequent events with a known user. Call on login/session restore. */
export function identifyUser(
  userId: string,
  userProps: MixpanelUserProps = {},
): void {
  try {
    const instance = getMixpanel();
    if (!instance) return;
    instance.identify(userId);
    if (Object.keys(userProps).length > 0) {
      instance.people.set(userProps);
    }
  } catch {
    // Analytics must never break the app.
  }
}

/** Clears the identified user so the next session starts anonymous. Call on logout. */
export function resetIdentity(): void {
  try {
    getMixpanel()?.reset();
  } catch {
    // Analytics must never break the app.
  }
}

/** Tracks a client-side page view. `path` should already exclude query/hash. */
export function trackPageView(path: string): void {
  trackEvent('page_viewed', { path });
}
