'use client';

import {
  Home,
  Search,
  CreditCard,
  Shield,
  Bell,
  Sparkles,
} from 'lucide-react';
import type { TutorialTour } from '@/lib/onboarding/tutorial';

/**
 * Guided tour shown to a tenant the first time they land on their dashboard.
 *
 * Each non-centered step points at a `data-tour="<target>"` element rendered
 * by the tenant dashboard. Steps whose target is absent are skipped
 * automatically, so this definition is safe even when parts of the dashboard
 * render conditionally.
 */
export const TENANT_DASHBOARD_TOUR: TutorialTour = {
  id: 'tenant-dashboard-v1',
  name: 'Welcome to Chioma',
  steps: [
    {
      id: 'intro',
      target: '',
      centered: true,
      icon: Sparkles,
      title: 'Welcome to Chioma 👋',
      body: "Let's take a quick tour of your dashboard so you know where everything lives. It takes less than a minute.",
    },
    {
      id: 'search',
      target: 'dashboard-search',
      icon: Search,
      title: 'Find your next home',
      body: 'Search listings by city, budget, and property type. Save a search and we will alert you when new matches go live.',
      placement: 'bottom',
    },
    {
      id: 'properties',
      target: 'dashboard-properties',
      icon: Home,
      title: 'Your properties & leases',
      body: 'Properties you rent or have inquired about show up here, along with their blockchain-backed lease agreements.',
      placement: 'auto',
    },
    {
      id: 'payments',
      target: 'dashboard-payments',
      icon: CreditCard,
      title: 'Pay rent on-chain',
      body: 'Pay rent instantly over Stellar and track every transaction. Payments are transparent and fee-minimal.',
      placement: 'auto',
    },
    {
      id: 'disputes',
      target: 'dashboard-disputes',
      icon: Shield,
      title: 'Raise & track disputes',
      body: 'If something goes wrong, open a dispute with evidence uploads and follow it through a structured resolution flow.',
      placement: 'auto',
    },
    {
      id: 'notifications',
      target: 'dashboard-notifications',
      icon: Bell,
      title: 'Stay in the loop',
      body: 'New messages, payment reminders, and listing alerts all land here. You can fine-tune them in Settings.',
      placement: 'left',
    },
  ],
};

export const ALL_TOURS = [TENANT_DASHBOARD_TOUR] as const;
