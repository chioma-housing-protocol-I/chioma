'use client';

import React from 'react';
import { TutorialProvider } from '@/contexts/TutorialContext';
import { TutorialOverlay } from '@/components/onboarding/TutorialOverlay';

/**
 * Wraps a subtree with the tutorial provider and mounts the spotlight overlay.
 *
 * Place this around any area that hosts guided tours (e.g. a dashboard layout).
 * Children call `useTutorial()` / `useTutorialAutoStart()` to drive a tour, and
 * tag the elements they want highlighted with `data-tour="<id>"`.
 */
export function TutorialRoot({ children }: { children: React.ReactNode }) {
  return (
    <TutorialProvider>
      {children}
      <TutorialOverlay />
    </TutorialProvider>
  );
}
