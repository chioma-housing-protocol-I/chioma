/**
 * Component interaction tests for Accordion/AccordionItem: click to
 * expand/collapse, both single and multiple modes.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { Accordion, AccordionItem } from '../Accordion';

describe('Accordion interactions', () => {
  it('click: expands a closed item', () => {
    render(
      <Accordion>
        <AccordionItem value="a" title="Section A">
          Content A
        </AccordionItem>
      </Accordion>,
    );

    const trigger = screen.getByRole('button', { name: 'Section A' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Content A')).toBeVisible();
  });

  it('click: single type closes the previously open item when another opens', () => {
    render(
      <Accordion type="single">
        <AccordionItem value="a" title="Section A">
          Content A
        </AccordionItem>
        <AccordionItem value="b" title="Section B">
          Content B
        </AccordionItem>
      </Accordion>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Section A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Section B' }));

    expect(
      screen.getByRole('button', { name: 'Section A' }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.getByRole('button', { name: 'Section B' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  it('click: single + collapsible allows closing the open item by clicking it again', () => {
    render(
      <Accordion type="single" collapsible>
        <AccordionItem value="a" title="Section A">
          Content A
        </AccordionItem>
      </Accordion>,
    );

    const trigger = screen.getByRole('button', { name: 'Section A' });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('click: single + non-collapsible keeps the item open on a second click', () => {
    render(
      <Accordion type="single" collapsible={false}>
        <AccordionItem value="a" title="Section A">
          Content A
        </AccordionItem>
      </Accordion>,
    );

    const trigger = screen.getByRole('button', { name: 'Section A' });
    fireEvent.click(trigger);
    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('click: multiple type allows more than one item open at once', () => {
    render(
      <Accordion type="multiple">
        <AccordionItem value="a" title="Section A">
          Content A
        </AccordionItem>
        <AccordionItem value="b" title="Section B">
          Content B
        </AccordionItem>
      </Accordion>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Section A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Section B' }));

    expect(
      screen.getByRole('button', { name: 'Section A' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByRole('button', { name: 'Section B' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  it('click: a disabled item cannot be toggled', () => {
    render(
      <Accordion>
        <AccordionItem value="a" title="Section A" disabled>
          Content A
        </AccordionItem>
      </Accordion>,
    );

    const trigger = screen.getByRole('button', { name: 'Section A' });
    expect(trigger).toBeDisabled();

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('click: notifies a controlled parent via onValueChange without updating itself', () => {
    const onValueChange = vi.fn();
    render(
      <Accordion value={[]} onValueChange={onValueChange}>
        <AccordionItem value="a" title="Section A">
          Content A
        </AccordionItem>
      </Accordion>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Section A' }));

    expect(onValueChange).toHaveBeenCalledWith(['a']);
    // Controlled: stays closed because the parent didn't pass the new value back.
    expect(
      screen.getByRole('button', { name: 'Section A' }),
    ).toHaveAttribute('aria-expanded', 'false');
  });
});
