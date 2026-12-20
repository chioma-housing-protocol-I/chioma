import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

const mockUsePathname = vi.fn(() => '/developer');

vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
}));

vi.mock('@/store/authStore', () => ({
  useAuth: () => ({
    user: {
      id: 'dev-1',
      firstName: 'Dev',
      lastName: 'User',
      role: 'developer',
    },
    logout: vi.fn(),
  }),
}));

vi.mock('@/components/Logo', () => ({
  default: () => React.createElement('div', { 'data-testid': 'logo' }, 'Logo'),
}));

vi.mock('next/link', () => ({
  default: (
    props: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
      children: React.ReactNode;
    },
  ) => React.createElement('a', props, props.children),
}));

import { DeveloperSidebar } from '../DeveloperSidebar';
import { developerNavItems } from '@/data/developer-nav-items';

describe('DeveloperSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsePathname.mockReturnValue('/developer');
  });

  it('renders every configured nav item as a link to its route', () => {
    render(
      <DeveloperSidebar
        isOpen={false}
        onClose={vi.fn()}
        navItems={developerNavItems}
      />,
    );

    for (const item of developerNavItems) {
      const link = screen.getByText(item.name).closest('a');
      expect(link).toHaveAttribute('href', item.href);
    }
  });

  it('marks the nav item matching the current route as active', () => {
    mockUsePathname.mockReturnValue('/developer/webhooks');
    render(
      <DeveloperSidebar
        isOpen={false}
        onClose={vi.fn()}
        navItems={developerNavItems}
      />,
    );

    const activeLink = screen.getByText('Webhooks').closest('a');
    expect(activeLink?.className).toContain('bg-indigo-500/20');

    const inactiveLink = screen.getByText('Dashboard').closest('a');
    expect(inactiveLink?.className).not.toContain('bg-indigo-500/20');
  });

  it('click: clicking a nav link closes the mobile sidebar', () => {
    const onClose = vi.fn();
    render(
      <DeveloperSidebar
        isOpen
        onClose={onClose}
        navItems={developerNavItems}
      />,
    );

    fireEvent.click(screen.getByText('Webhooks'));

    expect(onClose).toHaveBeenCalled();
  });

  it('click: clicking the mobile overlay closes the sidebar', () => {
    const onClose = vi.fn();
    const { container } = render(
      <DeveloperSidebar
        isOpen
        onClose={onClose}
        navItems={developerNavItems}
      />,
    );

    const overlay = container.querySelector('.fixed.inset-0.bg-black\\/60');
    expect(overlay).not.toBeNull();
    fireEvent.click(overlay as Element);

    expect(onClose).toHaveBeenCalled();
  });

  it('renders the same persistent navigation regardless of which /developer/* route is active', () => {
    mockUsePathname.mockReturnValue('/developer/status');
    const { rerender } = render(
      <DeveloperSidebar
        isOpen={false}
        onClose={vi.fn()}
        navItems={developerNavItems}
      />,
    );
    const namesOnStatus = developerNavItems.map((item) =>
      screen.getByText(item.name),
    );
    expect(namesOnStatus).toHaveLength(developerNavItems.length);

    mockUsePathname.mockReturnValue('/developer/webhooks');
    rerender(
      <DeveloperSidebar
        isOpen={false}
        onClose={vi.fn()}
        navItems={developerNavItems}
      />,
    );
    const namesOnWebhooks = developerNavItems.map((item) =>
      screen.getByText(item.name),
    );
    expect(namesOnWebhooks).toHaveLength(developerNavItems.length);
  });
});
