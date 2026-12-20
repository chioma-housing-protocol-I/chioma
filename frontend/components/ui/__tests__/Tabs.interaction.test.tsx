/**
 * Component interaction tests for Tabs: click, keyboard (arrow/Home/End/Enter/Space).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { Tabs, type TabItem } from '../Tabs';

const tabs: TabItem[] = [
  { id: 'one', label: 'One', content: <p>Content one</p> },
  { id: 'two', label: 'Two', content: <p>Content two</p> },
  { id: 'three', label: 'Three', content: <p>Content three</p>, disabled: true },
];

describe('Tabs interactions', () => {
  it('click: activates a tab and shows its panel', () => {
    render(<Tabs tabs={tabs} ariaLabel="Example" />);

    fireEvent.click(screen.getByRole('tab', { name: 'Two' }));

    expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('Content two')).toBeVisible();
  });

  it('click: calls onChange only when the active tab actually changes', () => {
    const onChange = vi.fn();
    render(<Tabs tabs={tabs} ariaLabel="Example" onChange={onChange} />);

    fireEvent.click(screen.getByRole('tab', { name: 'One' }));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('tab', { name: 'Two' }));
    expect(onChange).toHaveBeenCalledWith('two');
  });

  it('click: a disabled tab cannot be activated', () => {
    render(<Tabs tabs={tabs} ariaLabel="Example" />);

    fireEvent.click(screen.getByRole('tab', { name: 'Three' }));

    expect(screen.getByRole('tab', { name: 'Three' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
  });

  it('keyboard: ArrowRight moves focus to the next enabled tab and activates it (automatic mode)', () => {
    render(<Tabs tabs={tabs} ariaLabel="Example" />);

    const first = screen.getByRole('tab', { name: 'One' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });

    const second = screen.getByRole('tab', { name: 'Two' });
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute('aria-selected', 'true');
  });

  it('keyboard: ArrowRight skips a disabled tab and wraps around', () => {
    render(<Tabs tabs={tabs} ariaLabel="Example" />);

    const second = screen.getByRole('tab', { name: 'Two' });
    second.focus();
    fireEvent.keyDown(second, { key: 'ArrowRight' });

    // 'Three' is disabled, so focus should wrap back to 'One'.
    expect(screen.getByRole('tab', { name: 'One' })).toHaveFocus();
  });

  it('keyboard: Home/End jump to the first/last enabled tab', () => {
    render(<Tabs tabs={tabs} ariaLabel="Example" defaultValue="two" />);

    const second = screen.getByRole('tab', { name: 'Two' });
    second.focus();

    fireEvent.keyDown(second, { key: 'End' });
    // 'Three' is disabled, so End lands on the nearest enabled tab before it.
    expect(screen.getByRole('tab', { name: 'Two' })).toHaveFocus();

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Two' }), {
      key: 'Home',
    });
    expect(screen.getByRole('tab', { name: 'One' })).toHaveFocus();
  });

  it('keyboard: in manual activation mode, arrow keys move focus without activating', () => {
    const onChange = vi.fn();
    render(
      <Tabs
        tabs={tabs}
        ariaLabel="Example"
        activationMode="manual"
        onChange={onChange}
      />,
    );

    const first = screen.getByRole('tab', { name: 'One' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });

    const second = screen.getByRole('tab', { name: 'Two' });
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute('aria-selected', 'false');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(second, { key: 'Enter' });
    expect(second).toHaveAttribute('aria-selected', 'true');
    expect(onChange).toHaveBeenCalledWith('two');
  });

  it('keyboard: Space activates the focused tab in manual mode', () => {
    render(<Tabs tabs={tabs} ariaLabel="Example" activationMode="manual" />);

    const second = screen.getByRole('tab', { name: 'Two' });
    second.focus();
    fireEvent.keyDown(second, { key: ' ' });

    expect(second).toHaveAttribute('aria-selected', 'true');
  });
});
