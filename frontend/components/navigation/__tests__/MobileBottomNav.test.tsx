import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const pushMock = vi.fn();
const usePathnameMock = vi.fn(() => '/');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  usePathname: () => usePathnameMock(),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
    [key: string]: unknown;
  }) => React.createElement('a', { href, ...rest }, children),
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    const DynamicBottomSheet = ({
      isOpen,
      onClose,
      title,
      children,
    }: {
      isOpen: boolean;
      onClose: () => void;
      title?: string;
      children: React.ReactNode;
    }) =>
      isOpen
        ? React.createElement(
            'div',
            { role: 'dialog', 'aria-label': title ?? 'Dialog' },
            React.createElement(
              'button',
              { type: 'button', onClick: onClose },
              'Close sheet',
            ),
            children,
          )
        : null;
    DynamicBottomSheet.displayName = 'DynamicBottomSheet';
    return DynamicBottomSheet;
  },
}));

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const logoutMock = vi.fn().mockResolvedValue(undefined);
const useAuthMock = vi.fn();
vi.mock('@/store/authStore', () => ({
  useAuth: () => useAuthMock(),
  useAuthStore: (
    selector: (state: {
      isAuthenticated: boolean;
      updatePreferences: () => void;
    }) => unknown,
  ) => selector({ isAuthenticated: false, updatePreferences: vi.fn() }),
}));

const useAuthDisplayMock = vi.fn();
vi.mock('@/store/useAuthDisplay', () => ({
  useAuthDisplay: () => useAuthDisplayMock(),
}));

const TRANSLATIONS: Record<string, string> = {
  'navbar.findHome': 'Find a Home',
  'navbar.resources': 'Resources',
  'navbar.dashboard': 'Dashboard',
  'navbar.signIn': 'Sign in',
  'navbar.signOut': 'Sign out',
  'navbar.getStarted': 'Get started',
  'navbar.signedOut': 'Signed out successfully.',
  'navbar.mobileNavigation': 'Mobile navigation',
  'footer.shortStays': 'Short stays',
  'footer.subletting': 'Subletting',
  'theme.switchToLight': 'Switch to light mode',
  'theme.switchToDark': 'Switch to dark mode',
  'theme.lightMode': 'Light mode',
  'theme.darkMode': 'Dark mode',
};

vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    t: (key: string) => TRANSLATIONS[key] ?? key,
    locale: 'en',
    setLocale: vi.fn(),
  }),
}));

vi.mock('@/components/i18n/LanguageSwitcher', () => ({
  LanguageSwitcher: () => React.createElement('div', null, 'Language Switcher'),
}));

import { MobileBottomNav } from '../MobileBottomNav';

function setSignedOut() {
  useAuthMock.mockReturnValue({ logout: logoutMock });
  useAuthDisplayMock.mockReturnValue({
    isAuthenticated: false,
    role: undefined,
  });
}

function setSignedIn(role: 'user' | 'admin' = 'user') {
  useAuthMock.mockReturnValue({ logout: logoutMock });
  useAuthDisplayMock.mockReturnValue({
    isAuthenticated: true,
    role,
  });
}

describe('MobileBottomNav', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePathnameMock.mockReturnValue('/');
  });

  it('renders touch-friendly primary navigation links when signed out', () => {
    setSignedOut();
    render(<MobileBottomNav />);

    const nav = screen.getByRole('navigation', { name: 'Mobile navigation' });
    expect(nav).toBeInTheDocument();

    const homeLink = screen.getByRole('link', { name: 'Home' });
    expect(homeLink).toHaveAttribute('href', '/');
    expect(homeLink).toHaveAttribute('aria-current', 'page');
    expect(homeLink.className).toContain('min-h-[56px]');
    expect(homeLink.className).toContain('min-w-[44px]');

    expect(screen.getByRole('link', { name: 'Find a Home' })).toHaveAttribute(
      'href',
      '/properties',
    );
    expect(screen.getByRole('link', { name: 'Short stays' })).toHaveAttribute(
      'href',
      '/stays',
    );
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('renders authenticated links including Messages and role-aware Dashboard', () => {
    setSignedIn('admin');
    usePathnameMock.mockReturnValue('/properties');
    render(<MobileBottomNav />);

    expect(screen.getByRole('link', { name: 'Messages' })).toHaveAttribute(
      'href',
      '/messages',
    );
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(screen.getByRole('link', { name: 'Find a Home' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('hides bottom navigation on auth routes', () => {
    setSignedOut();
    usePathnameMock.mockReturnValue('/login');
    const { container } = render(<MobileBottomNav />);
    expect(container.firstChild).toBeNull();
  });

  it('opens the More sheet and allows signing out', async () => {
    setSignedIn('user');
    render(<MobileBottomNav />);

    fireEvent.click(
      screen.getByRole('button', { name: 'More navigation options' }),
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Resources' })).toHaveAttribute(
      'href',
      '/resources',
    );
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/settings',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
    });
    expect(pushMock).toHaveBeenCalledWith('/');
  });
});
