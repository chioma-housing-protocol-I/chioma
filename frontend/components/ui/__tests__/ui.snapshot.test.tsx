import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { Inbox } from 'lucide-react';

// Breadcrumbs reads the active pathname and renders through next/link. Both are
// stubbed so the rendered markup (and therefore the snapshot) is deterministic
// and independent of the Next.js router runtime.
vi.mock('next/navigation', () => ({
  usePathname: vi.fn(() => '/host/listings'),
}));

vi.mock('next/link', () => ({
  default: (
    props: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
      children: React.ReactNode;
    },
  ) => React.createElement('a', props, props.children),
}));

import { Button } from '../button';
import { Badge } from '../badge';
import { Alert, AlertTitle, AlertDescription } from '../alert';
import { Input } from '../input';
import { Label } from '../label';
import { Textarea } from '../textarea';
import {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableRow,
  TableHead,
  TableCell,
  TableCaption,
} from '../table';
import { EmptyState } from '../EmptyState';
import { LoadingSpinner } from '../LoadingSpinner';
import { SkeletonLoader } from '../SkeletonLoader';
import { SkeletonCard } from '../SkeletonCard';
import { Tooltip } from '../Tooltip';
import { Pagination } from '../Pagination';
import { Tabs } from '../Tabs';
import { Accordion, AccordionItem } from '../Accordion';
import { Breadcrumbs } from '../Breadcrumbs';

const noop = () => {};

/**
 * DOM snapshots for the shared UI primitives. These lock in the rendered
 * markup (elements, roles, ARIA wiring, and the classes each variant applies)
 * so an accidental change to a primitive's structure is caught by the fast
 * unit-test suite rather than only by the browser-based visual regression
 * gallery.
 */
describe('UI primitives', () => {
  it('Button renders every variant, size and state', () => {
    const { container } = render(
      <>
        <Button>Default</Button>
        <Button variant="destructive">Destructive</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="link">Link</Button>
        <Button size="sm">Small</Button>
        <Button size="lg">Large</Button>
        <Button disabled>Disabled</Button>
        <Button className="custom-class">With className</Button>
        <Button asChild>
          <a href="/properties">As child link</a>
        </Button>
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('Badge renders every variant', () => {
    const { container } = render(
      <>
        <Badge>Default</Badge>
        <Badge variant="secondary">Secondary</Badge>
        <Badge variant="destructive">Destructive</Badge>
        <Badge variant="outline">Outline</Badge>
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('Alert renders default and destructive variants', () => {
    const { container } = render(
      <>
        <Alert>
          <AlertTitle>Heads up</AlertTitle>
          <AlertDescription>Your changes have been saved.</AlertDescription>
        </Alert>
        <Alert variant="destructive">
          <AlertTitle>Something went wrong</AlertTitle>
          <AlertDescription>Please try again later.</AlertDescription>
        </Alert>
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('form fields render Input, Label and Textarea', () => {
    const { container } = render(
      <>
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" placeholder="you@example.com" />
        <Input id="disabled" disabled defaultValue="Read only" />
        <Textarea placeholder="Tell us more" rows={4} />
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('Table renders header, body, footer and caption', () => {
    const { container } = render(
      <Table>
        <TableCaption>Recent transactions</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Property</TableHead>
            <TableHead>Tenant</TableHead>
            <TableHead>Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Lekki Apartment</TableCell>
            <TableCell>Ada O.</TableCell>
            <TableCell>$1,200</TableCell>
          </TableRow>
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>Total</TableCell>
            <TableCell />
            <TableCell>$1,200</TableCell>
          </TableRow>
        </TableFooter>
      </Table>,
    );

    expect(container).toMatchSnapshot();
  });

  it('EmptyState renders default, action and dark variants', () => {
    const { container } = render(
      <>
        <EmptyState
          icon={Inbox}
          title="No listings yet"
          description="Create your first listing to start receiving bookings."
          actionLabel="Create listing"
          onAction={noop}
        />
        <EmptyState
          variant="dark"
          title="Nothing here"
          description="Check back later."
        />
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('LoadingSpinner renders each size and variant', () => {
    const { container } = render(
      <>
        <LoadingSpinner size="xs" />
        <LoadingSpinner size="sm" variant="neutral" />
        <LoadingSpinner size="lg" variant="white" label="Uploading" />
        <LoadingSpinner fullScreen />
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('SkeletonLoader renders each variant', () => {
    const { container } = render(
      <>
        <SkeletonLoader variant="text" lines={2} />
        <SkeletonLoader variant="card" />
        <SkeletonLoader variant="avatar" />
        <SkeletonLoader variant="table-row" />
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('SkeletonCard renders its block layout', () => {
    const { container } = render(<SkeletonCard />);

    expect(container).toMatchSnapshot();
  });

  it('Tooltip renders its content for both sides', () => {
    const { container } = render(
      <>
        <Tooltip content="Top tooltip">
          <Button>Hover me</Button>
        </Tooltip>
        <Tooltip content="Bottom tooltip" side="bottom">
          <span>Also me</span>
        </Tooltip>
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('Pagination renders compact, ellipsis, page-size and jump-to-page controls', () => {
    const { container } = render(
      <>
        <Pagination currentPage={2} totalPages={5} onPageChange={noop} />
        <Pagination currentPage={10} totalPages={25} onPageChange={noop} />
        <Pagination
          currentPage={1}
          totalPages={10}
          onPageChange={noop}
          pageSize={20}
          onPageSizeChange={noop}
          showJumpToPage
        />
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('Tabs renders horizontal and vertical layouts with a disabled tab', () => {
    const { container } = render(
      <>
        <Tabs
          ariaLabel="Listing sections"
          tabs={[
            { id: 'details', label: 'Details', content: <p>Details</p> },
            { id: 'amenities', label: 'Amenities', content: <p>Amenities</p> },
            { id: 'reviews', label: 'Reviews', content: <p>Reviews</p> },
          ]}
        />
        <Tabs
          orientation="vertical"
          defaultValue="billing"
          tabs={[
            { id: 'profile', label: 'Profile', content: <p>Profile</p> },
            {
              id: 'billing',
              label: 'Billing',
              content: <p>Billing</p>,
              disabled: true,
            },
          ]}
        />
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('Accordion renders single and multi-open items', () => {
    const { container } = render(
      <>
        <Accordion defaultValue={['one']} collapsible>
          <AccordionItem value="one" title="First question">
            <p>First answer</p>
          </AccordionItem>
          <AccordionItem value="two" title="Second question">
            <p>Second answer</p>
          </AccordionItem>
        </Accordion>
        <Accordion type="multiple" defaultValue={['a', 'b']}>
          <AccordionItem value="a" title="Section A">
            <p>Body A</p>
          </AccordionItem>
          <AccordionItem value="b" title="Section B">
            <p>Body B</p>
          </AccordionItem>
          <AccordionItem value="c" title="Section C" disabled>
            <p>Body C</p>
          </AccordionItem>
        </Accordion>
      </>,
    );

    expect(container).toMatchSnapshot();
  });

  it('Breadcrumbs renders the home link and trail', () => {
    const { container } = render(
      <Breadcrumbs
        items={[
          { label: 'Host', href: '/host' },
          { label: 'Listings', href: '/host/listings' },
          { label: 'Lekki Apartment' },
        ]}
      />,
    );

    expect(container).toMatchSnapshot();
  });
});
