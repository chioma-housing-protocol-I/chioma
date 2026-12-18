'use client';

import type { LucideIcon } from 'lucide-react';

/**
 * Guided product-tour ("tutorial") primitives.
 *
 * This is distinct from the email/profile onboarding wizard: it is a
 * spotlight walkthrough that highlights real UI elements on a page and walks
 * a first-time user through them with Next / Back / Skip controls.
 *
 * A step points at a live element via a `data-tour="<target>"` attribute.
 * Steps whose target is not on the current page are skipped gracefully so a
 * single tour definition can span a dashboard that renders conditionally.
 */

export type TutorialPlacement = 'top' | 'bottom' | 'left' | 'right' | 'auto';

export interface TutorialStep {
  /** Stable id, unique within a tour. Used for analytics + resume. */
  id: string;
  /** Value of the `data-tour` attribute on the element to highlight. */
  target: string;
  title: string;
  body: string;
  /** Optional icon shown beside the title. */
  icon?: LucideIcon;
  /** Preferred tooltip placement relative to the target. Defaults to 'auto'. */
  placement?: TutorialPlacement;
  /**
   * When true, the step highlights nothing and renders a centered modal card
   * (useful for intro / outro steps).
   */
  centered?: boolean;
}

export interface TutorialTour {
  /** Stable id, unique across the app. Drives persistence + analytics. */
  id: string;
  name: string;
  steps: TutorialStep[];
}

const STORAGE_PREFIX = 'chioma_tutorial';

function key(tourId: string): string {
  return `${STORAGE_PREFIX}:${tourId}`;
}

type TutorialRecord = {
  status: 'completed' | 'skipped';
  at: string;
};

function readRecord(tourId: string): TutorialRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key(tourId));
    if (!raw) return null;
    return JSON.parse(raw) as TutorialRecord;
  } catch {
    return null;
  }
}

function writeRecord(tourId: string, record: TutorialRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key(tourId), JSON.stringify(record));
  } catch {
    // Storage may be unavailable (private mode / quota). The tour still runs;
    // it just won't be remembered across sessions.
  }
}

/** True once the user has finished or dismissed this tour before. */
export function hasSeenTutorial(tourId: string): boolean {
  return readRecord(tourId) !== null;
}

export function markTutorialCompleted(tourId: string): void {
  writeRecord(tourId, { status: 'completed', at: new Date().toISOString() });
}

export function markTutorialSkipped(tourId: string): void {
  writeRecord(tourId, { status: 'skipped', at: new Date().toISOString() });
}

/** Clears the stored record so the tour can be replayed from the start. */
export function resetTutorial(tourId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key(tourId));
  } catch {
    // ignore
  }
}

/** Data attribute selector for a step target: tutorialTarget('x') -> [data-tour="x"]. */
export function tutorialTargetSelector(target: string): string {
  return `[data-tour="${CSS?.escape?.(target) ?? target}"]`;
}
