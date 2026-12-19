/**
 * Component interaction tests for Tooltip.
 *
 * Tooltip's show/hide is pure CSS (`group-hover`/`group-focus-within`), so
 * jsdom (which doesn't run a real layout/paint pipeline) can't assert the
 * resolved visual opacity. These tests instead assert the structural
 * contract hover/focus-visibility depends on: the tooltip is always in the
 * DOM, carries the classes that drive the hover/focus reveal, and is wired
 * up for assistive tech via `role="tooltip"` plus keyboard-focusable content.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { Tooltip } from '../Tooltip';

describe('Tooltip interactions', () => {
  it('hover: the tooltip text is present in the DOM before any interaction', () => {
    render(
      <Tooltip content="Helpful hint">
        <button type="button">Target</button>
      </Tooltip>,
    );

    expect(screen.getByRole('tooltip')).toHaveTextContent('Helpful hint');
  });

  it('hover: tooltip starts hidden and is revealed via group-hover on mouse enter', () => {
    render(
      <Tooltip content="Helpful hint">
        <button type="button">Target</button>
      </Tooltip>,
    );

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('opacity-0');
    expect(tooltip.className).toContain('group-hover:opacity-100');

    // jsdom does not evaluate :hover-driven CSS, so this only exercises that
    // the event handler path doesn't throw; visibility itself is asserted
    // above via the always-present group-hover utility class.
    fireEvent.mouseEnter(screen.getByText('Target'));
    expect(tooltip).toBeInTheDocument();
  });

  it('keyboard: tooltip is also revealed via group-focus-within so keyboard users can see it', () => {
    render(
      <Tooltip content="Helpful hint">
        <button type="button">Target</button>
      </Tooltip>,
    );

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('group-focus-within:opacity-100');

    screen.getByText('Target').focus();
    expect(screen.getByText('Target')).toHaveFocus();
  });

  it('positions the tooltip above the target by default and below when side="bottom"', () => {
    const { rerender } = render(
      <Tooltip content="Helpful hint">
        <button type="button">Target</button>
      </Tooltip>,
    );
    expect(screen.getByRole('tooltip').className).toContain('bottom-full');

    rerender(
      <Tooltip content="Helpful hint" side="bottom">
        <button type="button">Target</button>
      </Tooltip>,
    );
    expect(screen.getByRole('tooltip').className).toContain('top-full');
  });
});
