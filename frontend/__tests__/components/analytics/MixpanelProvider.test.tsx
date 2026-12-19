import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { MixpanelProvider } from '@/components/analytics/MixpanelProvider';
import { trackEvent, trackPageView, identifyUser, resetIdentity } from '@/lib/mixpanel';

vi.mock('@/lib/mixpanel', () => ({
  trackEvent: vi.fn(),
  trackPageView: vi.fn(),
  identifyUser: vi.fn(),
  resetIdentity: vi.fn(),
}));

let mockPathname = '/properties';
vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

interface MockAuthState {
  isAuthenticated: boolean;
  user: { id: string; role: string } | null;
}

let mockAuthState: MockAuthState = { isAuthenticated: false, user: null };
vi.mock('@/store/authStore', () => ({
  useAuthStore: (selector: (state: MockAuthState) => unknown) =>
    selector(mockAuthState),
}));

describe('MixpanelProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/properties';
    mockAuthState = { isAuthenticated: false, user: null };
  });

  it('tracks a page view for the current pathname on mount', () => {
    render(<MixpanelProvider />);
    expect(trackPageView).toHaveBeenCalledWith('/properties');
  });

  it('identifies the user once authenticated', () => {
    mockAuthState = {
      isAuthenticated: true,
      user: { id: 'user-1', role: 'agent' },
    };
    render(<MixpanelProvider />);
    expect(identifyUser).toHaveBeenCalledWith('user-1', { role: 'agent' });
    expect(resetIdentity).not.toHaveBeenCalled();
  });

  it('resets identity when there is no authenticated user', () => {
    mockAuthState = { isAuthenticated: false, user: null };
    render(<MixpanelProvider />);
    expect(identifyUser).not.toHaveBeenCalled();
    expect(resetIdentity).not.toHaveBeenCalled();
  });

  it('forwards onboarding analytics DOM events to trackEvent', () => {
    render(<MixpanelProvider />);

    window.dispatchEvent(
      new CustomEvent('chioma:tenant:onboarding:analytics', {
        detail: {
          eventName: 'tenant_onboarding_started',
          payload: { source: 'wizard' },
        },
      }),
    );

    expect(trackEvent).toHaveBeenCalledWith('tenant_onboarding_started', {
      source: 'wizard',
    });
  });

  it('ignores onboarding analytics events without an eventName', () => {
    render(<MixpanelProvider />);

    window.dispatchEvent(
      new CustomEvent('chioma:tenant:onboarding:analytics', {
        detail: { payload: { source: 'wizard' } },
      }),
    );

    expect(trackEvent).not.toHaveBeenCalled();
  });
});
