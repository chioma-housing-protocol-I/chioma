'use client';

import { useState, type ReactNode } from 'react';
import { KeyRound, Menu, Webhook } from 'lucide-react';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { DeveloperSidebar } from '@/components/developer/DeveloperSidebar';
import { developerNavItems } from '@/data/developer-nav-items';
import { useAuth } from '@/store/authStore';
import { isDeveloperPortalUser } from '@/lib/developer-webhooks';

export default function DeveloperLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 text-white flex flex-col lg:flex-row">
        <DeveloperSidebar
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          navItems={developerNavItems}
        />

        <div className="flex-1 lg:ml-64 flex flex-col min-w-0">
          <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            <header className="rounded-[32px] border border-white/10 bg-white/5 p-6 shadow-2xl shadow-slate-950/30">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex items-start gap-3">
                  <button
                    onClick={() => setIsSidebarOpen(true)}
                    className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center p-2 -ml-2 -mt-1 text-blue-200 hover:bg-white/10 rounded-xl transition-colors"
                    aria-label="Open sidebar"
                  >
                    <Menu size={24} />
                  </button>
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full bg-blue-500/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-blue-100">
                      <Webhook className="h-3.5 w-3.5" />
                      Developer Portal
                    </div>
                    <h1 className="mt-4 text-3xl font-bold tracking-tight">
                      Manage outbound integrations
                    </h1>
                    <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300 sm:text-base">
                      Configure webhooks, inspect delivery activity, and validate
                      payloads for external systems connected to Chioma.
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- /api/docs serves proxied Swagger HTML, not a Next.js page */}
                  <a
                    href="/api/docs"
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-slate-950/35 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
                  >
                    <KeyRound className="h-4 w-4" />
                    API documentation
                  </a>
                </div>
              </div>
            </header>

            <main id="main-content" tabIndex={-1} className="py-6">
              {loading ? (
                <section className="rounded-3xl border border-white/10 bg-white/5 p-6 text-slate-200">
                  Loading developer portal...
                </section>
              ) : !isDeveloperPortalUser(user) ? (
                <section className="rounded-3xl border border-amber-300/20 bg-amber-500/10 p-6 text-amber-50">
                  <h2 className="text-2xl font-semibold">
                    Developer access required
                  </h2>
                  <p className="mt-3 text-sm text-amber-100/80">
                    This portal is restricted to admin and developer integration
                    accounts.
                  </p>
                </section>
              ) : (
                children
              )}
            </main>
          </div>
        </div>
      </div>
    </ProtectedRoute>
  );
}
