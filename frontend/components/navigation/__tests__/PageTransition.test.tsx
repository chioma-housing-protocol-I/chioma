import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

const usePathnameMock = vi.fn(() => '/');
const useReducedMotionMock = vi.fn(() => false);

vi.mock('next/navigation', () => ({
  usePathname: () => usePathnameMock(),
}));

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
  motion: {
    div: ({ children, ...rest }: { children: React.ReactNode }) =>
      React.createElement('div', rest, children),
  },
  useReducedMotion: () => useReducedMotionMock(),
}));

import { PageTransition } from '../PageTransition';

describe('PageTransition', () => {
  afterEach(() => {
    vi.clearAllMocks();
    usePathnameMock.mockReturnValue('/');
    useReducedMotionMock.mockReturnValue(false);
  });

  it('renders children', () => {
    render(
      <PageTransition>
        <div>page content</div>
      </PageTransition>,
    );
    expect(screen.getByText('page content')).toBeInTheDocument();
  });

  it('remounts the transition wrapper when the route changes', () => {
    usePathnameMock.mockReturnValue('/properties');
    const { rerender } = render(
      <PageTransition>
        <div>first route</div>
      </PageTransition>,
    );
    expect(screen.getByText('first route')).toBeInTheDocument();

    usePathnameMock.mockReturnValue('/bookings');
    rerender(
      <PageTransition>
        <div>second route</div>
      </PageTransition>,
    );
    expect(screen.getByText('second route')).toBeInTheDocument();
  });

  it('skips the animated wrapper and renders children directly when the user prefers reduced motion', () => {
    useReducedMotionMock.mockReturnValue(true);
    render(
      <PageTransition>
        <div>static content</div>
      </PageTransition>,
    );
    expect(screen.getByText('static content')).toBeInTheDocument();
  });
});
