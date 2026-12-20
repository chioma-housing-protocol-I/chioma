'use client';

import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import {
  getPushPermission,
  isPushSupported,
  isSubscribedToPush,
  subscribeToPush,
  unsubscribeFromPush,
} from '@/lib/push-notifications';

/**
 * Lets the user opt in to (or out of) browser push notifications for
 * important events (#2273). Renders nothing when the browser doesn't
 * support the Push API, or permission was already denied at the OS/browser
 * level, since there's nothing actionable to offer in either case.
 */
export default function PushNotificationToggle() {
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] =
    useState<NotificationPermission | 'unsupported'>('unsupported');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isPushSupported()) return;
    setSupported(true);
    setPermission(getPushPermission());
    isSubscribedToPush().then(setSubscribed);
  }, []);

  if (!supported || permission === 'denied') {
    return null;
  }

  const handleToggle = async () => {
    setBusy(true);
    try {
      if (subscribed) {
        await unsubscribeFromPush();
        setSubscribed(false);
      } else {
        const ok = await subscribeToPush();
        setSubscribed(ok);
        setPermission(getPushPermission());
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={handleToggle}
      disabled={busy}
      className="flex items-center gap-1.5 text-sm font-medium text-blue-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      aria-pressed={subscribed}
    >
      {subscribed ? <Bell size={16} /> : <BellOff size={16} />}
      {subscribed ? 'Push notifications on' : 'Enable push notifications'}
    </button>
  );
}
