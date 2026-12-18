'use client';

import { useEffect } from 'react';
import { useTutorial } from '@/contexts/TutorialContext';
import type { TutorialTour } from '@/lib/onboarding/tutorial';

interface AutoStartOptions {
  /** Skip auto-start entirely (e.g. while auth/data is still loading). */
  enabled?: boolean;
  /** Replay the tour even if the user has already seen it. */
  force?: boolean;
  /** Delay before starting, giving the target elements time to mount (ms). */
  delay?: number;
}

/**
 * Starts a tour once on mount for first-time users. No-ops if the user has
 * already completed or skipped the tour (unless `force` is set), or if another
 * tour is already running.
 */
export function useTutorialAutoStart(
  tour: TutorialTour,
  { enabled = true, force = false, delay = 400 }: AutoStartOptions = {},
) {
  const { startTour, isActive } = useTutorial();

  useEffect(() => {
    if (!enabled || isActive) return;
    const timeout = window.setTimeout(() => {
      startTour(tour, { force });
    }, delay);
    return () => window.clearTimeout(timeout);
    // Intentionally keyed on the tour id + gating flags, not the callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour.id, enabled, force, delay]);
}
