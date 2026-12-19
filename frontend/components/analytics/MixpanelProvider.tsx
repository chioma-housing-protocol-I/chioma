'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import {
  trackEvent,
  trackPageView,
  identifyUser,
  resetIdentity,
} from '@/lib/mixpanel';

interface OnboardingAnalyticsEventDetail {
  eventName?: string;
  payload?: Record<string, unknown>;
}

/**
 * Wires Mixpanel into the app shell:
 *  - tracks a `page_viewed` event on every route change (pathname only —
 *    `usePathname()` already excludes the query string, matching the
 *    PII rules used elsewhere, e.g. `sanitizeRoute` for web vitals).
 *  - identifies/resets the Mixpanel user as auth state changes.
 *  - bridges the existing `chioma:tenant:onboarding:analytics` DOM event
 *    (dispatched by `trackTenantOnboardingEvent`) into Mixpanel, so
 *    onboarding instrumentation doesn't need its own Mixpanel calls.
 *
 * Mounted once in `RootLayoutClient`. Renders nothing.
 */
export function MixpanelProvider() {
  const pathname = usePathname();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const userRole = useAuthStore((state) => state.user?.role ?? null);
  const identifiedUserId = useRef<string | null>(null);

  useEffect(() => {
    if (pathname) trackPageView(pathname);
  }, [pathname]);

  useEffect(() => {
    if (isAuthenticated && userId) {
      if (identifiedUserId.current !== userId) {
        identifyUser(userId, userRole ? { role: userRole } : {});
        identifiedUserId.current = userId;
      }
    } else if (identifiedUserId.current !== null) {
      resetIdentity();
      identifiedUserId.current = null;
    }
  }, [isAuthenticated, userId, userRole]);

  useEffect(() => {
    function onOnboardingAnalytics(event: Event) {
      const detail = (event as CustomEvent<OnboardingAnalyticsEventDetail>)
        .detail;
      if (!detail?.eventName) return;
      trackEvent(detail.eventName, detail.payload ?? {});
    }

    window.addEventListener(
      'chioma:tenant:onboarding:analytics',
      onOnboardingAnalytics,
    );
    return () =>
      window.removeEventListener(
        'chioma:tenant:onboarding:analytics',
        onOnboardingAnalytics,
      );
  }, []);

  return null;
}
