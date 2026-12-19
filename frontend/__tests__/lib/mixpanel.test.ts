import { describe, it, expect, vi, beforeEach } from 'vitest';

const trackMock = vi.fn();
const identifyMock = vi.fn();
const peopleSetMock = vi.fn();
const resetMock = vi.fn();
const initMock = vi.fn();

vi.mock('mixpanel-browser', () => ({
  default: {
    init: initMock,
    track: trackMock,
    identify: identifyMock,
    people: { set: peopleSetMock },
    reset: resetMock,
  },
}));

let mockToken: string | undefined;
vi.mock('@/lib/env', () => ({
  env: Object.defineProperty({}, 'NEXT_PUBLIC_MIXPANEL_TOKEN', {
    enumerable: true,
    get: () => mockToken,
  }),
}));

import { trackEvent, identifyUser, resetIdentity, trackPageView } from '@/lib/mixpanel';
import { __resetMixpanelClientForTests } from '@/lib/mixpanel/client';

describe('mixpanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetMixpanelClientForTests();
    mockToken = undefined;
  });

  describe('without a configured token', () => {
    it('never initializes or calls the SDK', () => {
      trackEvent('property_viewed', { propertyId: 'p1' });
      identifyUser('user-1');
      resetIdentity();

      expect(initMock).not.toHaveBeenCalled();
      expect(trackMock).not.toHaveBeenCalled();
      expect(identifyMock).not.toHaveBeenCalled();
      expect(resetMock).not.toHaveBeenCalled();
    });
  });

  describe('with a configured token', () => {
    beforeEach(() => {
      mockToken = 'test-token';
    });

    it('initializes the SDK exactly once, lazily on first use', () => {
      trackEvent('property_viewed', { propertyId: 'p1' });
      trackEvent('property_favorited', { propertyId: 'p1' });

      expect(initMock).toHaveBeenCalledTimes(1);
      expect(initMock).toHaveBeenCalledWith(
        'test-token',
        expect.objectContaining({ respect_dnt: true, ip: false }),
      );
      expect(trackMock).toHaveBeenCalledTimes(2);
      expect(trackMock).toHaveBeenNthCalledWith(1, 'property_viewed', {
        propertyId: 'p1',
      });
    });

    it('tracks page views with the given path', () => {
      trackPageView('/properties/123');
      expect(trackMock).toHaveBeenCalledWith('page_viewed', {
        path: '/properties/123',
      });
    });

    it('identifies a user and sets people properties when provided', () => {
      identifyUser('user-1', { role: 'agent' });
      expect(identifyMock).toHaveBeenCalledWith('user-1');
      expect(peopleSetMock).toHaveBeenCalledWith({ role: 'agent' });
    });

    it('identifies a user without calling people.set when no props are given', () => {
      identifyUser('user-1');
      expect(identifyMock).toHaveBeenCalledWith('user-1');
      expect(peopleSetMock).not.toHaveBeenCalled();
    });

    it('resets identity', () => {
      resetIdentity();
      expect(resetMock).toHaveBeenCalledTimes(1);
    });

    it('never throws if the underlying SDK call throws', () => {
      trackMock.mockImplementationOnce(() => {
        throw new Error('network down');
      });
      expect(() => trackEvent('whatever')).not.toThrow();
    });
  });
});
