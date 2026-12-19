import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mocks = vi.hoisted(() => ({
  isPushSupported: vi.fn(),
  getPushPermission: vi.fn(),
  isSubscribedToPush: vi.fn(),
  subscribeToPush: vi.fn(),
  unsubscribeFromPush: vi.fn(),
}));

vi.mock('@/lib/push-notifications', () => mocks);

import PushNotificationToggle from '../PushNotificationToggle';

describe('PushNotificationToggle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing when push is unsupported', async () => {
    mocks.isPushSupported.mockReturnValue(false);
    mocks.getPushPermission.mockReturnValue('unsupported');

    const { container } = render(React.createElement(PushNotificationToggle));

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('renders nothing when permission was already denied', async () => {
    mocks.isPushSupported.mockReturnValue(true);
    mocks.getPushPermission.mockReturnValue('denied');
    mocks.isSubscribedToPush.mockResolvedValue(false);

    const { container } = render(React.createElement(PushNotificationToggle));

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('offers to enable push when supported and not yet subscribed', async () => {
    mocks.isPushSupported.mockReturnValue(true);
    mocks.getPushPermission.mockReturnValue('default');
    mocks.isSubscribedToPush.mockResolvedValue(false);

    render(React.createElement(PushNotificationToggle));

    expect(
      await screen.findByRole('button', { name: /enable push notifications/i }),
    ).toBeInTheDocument();
  });

  it('subscribes on click and flips to the subscribed state', async () => {
    mocks.isPushSupported.mockReturnValue(true);
    mocks.getPushPermission.mockReturnValue('default');
    mocks.isSubscribedToPush.mockResolvedValue(false);
    mocks.subscribeToPush.mockResolvedValue(true);

    render(React.createElement(PushNotificationToggle));

    const button = await screen.findByRole('button', {
      name: /enable push notifications/i,
    });
    fireEvent.click(button);

    expect(
      await screen.findByRole('button', { name: /push notifications on/i }),
    ).toBeInTheDocument();
    expect(mocks.subscribeToPush).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes on click when already subscribed', async () => {
    mocks.isPushSupported.mockReturnValue(true);
    mocks.getPushPermission.mockReturnValue('granted');
    mocks.isSubscribedToPush.mockResolvedValue(true);
    mocks.unsubscribeFromPush.mockResolvedValue(undefined);

    render(React.createElement(PushNotificationToggle));

    const button = await screen.findByRole('button', {
      name: /push notifications on/i,
    });
    fireEvent.click(button);

    expect(
      await screen.findByRole('button', { name: /enable push notifications/i }),
    ).toBeInTheDocument();
    expect(mocks.unsubscribeFromPush).toHaveBeenCalledTimes(1);
  });
});
