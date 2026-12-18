'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  hasSeenTutorial,
  markTutorialCompleted,
  markTutorialSkipped,
  type TutorialStep,
  type TutorialTour,
} from '@/lib/onboarding/tutorial';

type TutorialEventName =
  | 'tutorial_started'
  | 'tutorial_step_viewed'
  | 'tutorial_skipped'
  | 'tutorial_completed';

interface TutorialEventPayload {
  tourId: string;
  stepId?: string;
  step?: number;
  totalSteps?: number;
  progressPercent?: number;
}

interface TutorialContextValue {
  /** The tour currently running, or null when idle. */
  activeTour: TutorialTour | null;
  /** Zero-based index of the step on screen. */
  currentStepIndex: number;
  /** The step on screen, or null when idle. */
  currentStep: TutorialStep | null;
  isActive: boolean;
  /**
   * Begin a tour. When `force` is false (default) a tour the user has already
   * seen is ignored, which makes auto-starting on mount safe.
   * Returns true if the tour actually started.
   */
  startTour: (tour: TutorialTour, options?: { force?: boolean }) => boolean;
  next: () => void;
  prev: () => void;
  /** Dismiss the tour early and remember it as skipped. */
  skip: () => void;
  /** Jump to an arbitrary step index (clamped). */
  goToStep: (index: number) => void;
}

const TutorialContext = createContext<TutorialContextValue | null>(null);

function emitTutorialEvent(
  eventName: TutorialEventName,
  payload: TutorialEventPayload,
) {
  if (typeof window === 'undefined') return;
  // Reuse the shared onboarding analytics channel so existing listeners
  // (see OnboardingContext) receive tutorial telemetry too.
  window.dispatchEvent(
    new CustomEvent('chioma:onboarding:event', {
      detail: { eventName, payload, ts: new Date().toISOString() },
    }),
  );
}

export function TutorialProvider({ children }: { children: React.ReactNode }) {
  const [activeTour, setActiveTour] = useState<TutorialTour | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  // Guards against double-firing the completion analytics event.
  const finishedRef = useRef(false);

  const trackStep = useCallback((tour: TutorialTour, index: number) => {
    const step = tour.steps[index];
    if (!step) return;
    emitTutorialEvent('tutorial_step_viewed', {
      tourId: tour.id,
      stepId: step.id,
      step: index + 1,
      totalSteps: tour.steps.length,
      progressPercent: Math.round(((index + 1) / tour.steps.length) * 100),
    });
  }, []);

  const startTour = useCallback(
    (tour: TutorialTour, options?: { force?: boolean }) => {
      if (!tour.steps.length) return false;
      if (!options?.force && hasSeenTutorial(tour.id)) return false;

      finishedRef.current = false;
      setActiveTour(tour);
      setCurrentStepIndex(0);
      emitTutorialEvent('tutorial_started', {
        tourId: tour.id,
        totalSteps: tour.steps.length,
      });
      trackStep(tour, 0);
      return true;
    },
    [trackStep],
  );

  const complete = useCallback(() => {
    if (!activeTour || finishedRef.current) return;
    finishedRef.current = true;
    markTutorialCompleted(activeTour.id);
    emitTutorialEvent('tutorial_completed', {
      tourId: activeTour.id,
      totalSteps: activeTour.steps.length,
      progressPercent: 100,
    });
    setActiveTour(null);
    setCurrentStepIndex(0);
  }, [activeTour]);

  const skip = useCallback(() => {
    if (!activeTour || finishedRef.current) return;
    finishedRef.current = true;
    markTutorialSkipped(activeTour.id);
    emitTutorialEvent('tutorial_skipped', {
      tourId: activeTour.id,
      stepId: activeTour.steps[currentStepIndex]?.id,
      step: currentStepIndex + 1,
      totalSteps: activeTour.steps.length,
      progressPercent: Math.round(
        ((currentStepIndex + 1) / activeTour.steps.length) * 100,
      ),
    });
    setActiveTour(null);
    setCurrentStepIndex(0);
  }, [activeTour, currentStepIndex]);

  const next = useCallback(() => {
    if (!activeTour) return;
    const lastIndex = activeTour.steps.length - 1;
    if (currentStepIndex >= lastIndex) {
      complete();
      return;
    }
    const nextIndex = currentStepIndex + 1;
    setCurrentStepIndex(nextIndex);
    trackStep(activeTour, nextIndex);
  }, [activeTour, currentStepIndex, complete, trackStep]);

  const prev = useCallback(() => {
    if (!activeTour || currentStepIndex === 0) return;
    const prevIndex = currentStepIndex - 1;
    setCurrentStepIndex(prevIndex);
    trackStep(activeTour, prevIndex);
  }, [activeTour, currentStepIndex, trackStep]);

  const goToStep = useCallback(
    (index: number) => {
      if (!activeTour) return;
      const clamped = Math.max(
        0,
        Math.min(index, activeTour.steps.length - 1),
      );
      setCurrentStepIndex(clamped);
      trackStep(activeTour, clamped);
    },
    [activeTour, trackStep],
  );

  const value = useMemo<TutorialContextValue>(
    () => ({
      activeTour,
      currentStepIndex,
      currentStep: activeTour?.steps[currentStepIndex] ?? null,
      isActive: activeTour !== null,
      startTour,
      next,
      prev,
      skip,
      goToStep,
    }),
    [activeTour, currentStepIndex, startTour, next, prev, skip, goToStep],
  );

  return (
    <TutorialContext.Provider value={value}>
      {children}
    </TutorialContext.Provider>
  );
}

export function useTutorial() {
  const value = useContext(TutorialContext);
  if (!value) {
    throw new Error('useTutorial must be used within a TutorialProvider');
  }
  return value;
}
