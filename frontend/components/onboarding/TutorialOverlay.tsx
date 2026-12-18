'use client';

import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTutorial } from '@/contexts/TutorialContext';
import {
  tutorialTargetSelector,
  type TutorialPlacement,
} from '@/lib/onboarding/tutorial';

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const SPOTLIGHT_PADDING = 8;
const TOOLTIP_GAP = 12;
const TOOLTIP_WIDTH = 320;
const VIEWPORT_MARGIN = 12;

/** Resolve the DOM rect for the active step's target, if it is on screen. */
function useTargetRect(target: string | null, stepIndex: number): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);

  const measure = useCallback(() => {
    if (!target) {
      setRect(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(
      tutorialTargetSelector(target),
    );
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [target]);

  // Scroll the target into view when the step changes, then measure.
  useLayoutEffect(() => {
    if (!target) {
      setRect(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(
      tutorialTargetSelector(target),
    );
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // Measure after the smooth scroll settles.
    const raf = requestAnimationFrame(measure);
    const timeout = window.setTimeout(measure, 350);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timeout);
    };
  }, [target, stepIndex, measure]);

  useEffect(() => {
    if (!target) return;
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [target, measure]);

  return rect;
}

/** Decide where the tooltip sits and clamp it to the viewport. */
function computeTooltipPosition(
  rect: Rect | null,
  placement: TutorialPlacement,
): { top: number; left: number; placement: Exclude<TutorialPlacement, 'auto'> } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // Centered / no target: dead center-ish, biased toward the top third.
  if (!rect) {
    return {
      top: Math.max(VIEWPORT_MARGIN, vh / 2 - 120),
      left: Math.max(VIEWPORT_MARGIN, vw / 2 - TOOLTIP_WIDTH / 2),
      placement: 'bottom',
    };
  }

  let resolved: Exclude<TutorialPlacement, 'auto'>;
  if (placement === 'auto') {
    const spaceBelow = vh - (rect.top + rect.height);
    const spaceAbove = rect.top;
    const spaceRight = vw - (rect.left + rect.width);
    if (spaceBelow > 200) resolved = 'bottom';
    else if (spaceAbove > 200) resolved = 'top';
    else if (spaceRight > TOOLTIP_WIDTH + 40) resolved = 'right';
    else resolved = 'left';
  } else {
    resolved = placement;
  }

  let top = 0;
  let left = 0;
  switch (resolved) {
    case 'bottom':
      top = rect.top + rect.height + TOOLTIP_GAP;
      left = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
      break;
    case 'top':
      top = rect.top - TOOLTIP_GAP; // translated up via transform in render
      left = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
      break;
    case 'right':
      top = rect.top;
      left = rect.left + rect.width + TOOLTIP_GAP;
      break;
    case 'left':
      top = rect.top;
      left = rect.left - TOOLTIP_WIDTH - TOOLTIP_GAP;
      break;
  }

  // Clamp horizontally into the viewport.
  left = Math.min(
    Math.max(left, VIEWPORT_MARGIN),
    vw - TOOLTIP_WIDTH - VIEWPORT_MARGIN,
  );
  top = Math.max(top, VIEWPORT_MARGIN);

  return { top, left, placement: resolved };
}

export function TutorialOverlay() {
  const {
    activeTour,
    currentStep,
    currentStepIndex,
    next,
    prev,
    skip,
  } = useTutorial();

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isCentered = Boolean(currentStep?.centered);
  const target = currentStep && !isCentered ? currentStep.target : null;
  const rect = useTargetRect(target, currentStepIndex);

  // A step that targets an element missing from the page is auto-advanced so a
  // tour can safely include steps for conditionally-rendered UI.
  const targetMissing = Boolean(target) && rect === null;
  useEffect(() => {
    if (!activeTour || !targetMissing) return;
    const timeout = window.setTimeout(() => next(), 400);
    return () => window.clearTimeout(timeout);
  }, [activeTour, targetMissing, currentStepIndex, next]);

  // Keyboard navigation.
  useEffect(() => {
    if (!activeTour) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        skip();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTour, next, prev, skip]);

  if (!mounted || !activeTour || !currentStep) return null;
  if (targetMissing) return null; // waiting to auto-advance

  const total = activeTour.steps.length;
  const stepNumber = currentStepIndex + 1;
  const isFirst = currentStepIndex === 0;
  const isLast = currentStepIndex === total - 1;
  const Icon = currentStep.icon;

  const useCenter = isCentered || !rect;
  const { top, left, placement } = computeTooltipPosition(
    useCenter ? null : rect,
    currentStep.placement ?? 'auto',
  );
  const translateY = placement === 'top' ? '-100%' : '0';

  const spotlight = rect
    ? {
        top: rect.top - SPOTLIGHT_PADDING,
        left: rect.left - SPOTLIGHT_PADDING,
        width: rect.width + SPOTLIGHT_PADDING * 2,
        height: rect.height + SPOTLIGHT_PADDING * 2,
      }
    : null;

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="tutorial-overlay"
        className="fixed inset-0 z-[9999]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        role="dialog"
        aria-modal="true"
        aria-label={`${activeTour.name}: ${currentStep.title}`}
      >
        {/* Backdrop + spotlight cutout. The box-shadow dims everything except
            the padded target rect. Centered steps use a plain dim backdrop. */}
        {spotlight && !useCenter ? (
          <motion.div
            layout
            className="pointer-events-none absolute rounded-xl ring-2 ring-white/70"
            style={{
              top: spotlight.top,
              left: spotlight.left,
              width: spotlight.width,
              height: spotlight.height,
              boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.72)',
            }}
            transition={{ type: 'spring', stiffness: 400, damping: 36 }}
          />
        ) : (
          <div className="absolute inset-0 bg-slate-950/72" />
        )}

        {/* Click-catcher so interactions with the page are blocked while the
            tour runs. Clicking outside the tooltip advances the tour. */}
        <button
          type="button"
          aria-hidden="true"
          tabIndex={-1}
          onClick={next}
          className="absolute inset-0 h-full w-full cursor-default"
        />

        {/* Tooltip / step card */}
        <motion.div
          key={currentStep.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className={cn(
            'absolute w-[320px] max-w-[calc(100vw-24px)] rounded-2xl border border-white/10',
            'bg-slate-900 p-5 text-white shadow-2xl shadow-black/40',
          )}
          style={{ top, left, transform: `translateY(${translateY})` }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={skip}
            aria-label="Skip tutorial"
            className="absolute right-3 top-3 rounded-lg p-1 text-blue-200/50 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>

          <div className="flex items-start gap-3 pr-6">
            {Icon && (
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/20">
                <Icon size={18} className="text-blue-400" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight">
                {currentStep.title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-blue-100/70">
                {currentStep.body}
              </p>
            </div>
          </div>

          {/* Progress dots */}
          <div className="mt-4 flex items-center gap-1.5">
            {activeTour.steps.map((s, i) => (
              <span
                key={s.id}
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  i === currentStepIndex
                    ? 'w-5 bg-blue-500'
                    : i < currentStepIndex
                      ? 'w-1.5 bg-blue-400'
                      : 'w-1.5 bg-white/20',
                )}
              />
            ))}
          </div>

          {/* Controls */}
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-blue-200/50">
              {stepNumber} of {total}
            </span>
            <div className="flex items-center gap-2">
              {!isFirst && (
                <button
                  type="button"
                  onClick={prev}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  <ChevronLeft size={14} />
                  Back
                </button>
              )}
              <button
                type="button"
                onClick={next}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
              >
                {isLast ? 'Finish' : 'Next'}
                {!isLast && <ChevronRight size={14} />}
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
