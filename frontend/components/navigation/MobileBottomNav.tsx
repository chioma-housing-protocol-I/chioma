'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home,
  Search,
  MessageSquare,
  Calendar,
  LayoutDashboard,
  User,
  Menu,
  BookOpen,
  Building2,
  Settings,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react';
import { useAuth } from '@/store/authStore';
import { useAuthDisplay } from '@/store/useAuthDisplay';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/lib/i18n';
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher';
import toast from 'react-hot-toast';

const BottomSheet = dynamic(
  () => import('@/components/ui/BottomSheet').then((m) => m.BottomSheet),
  { ssr: false },
);

const AUTH_ROUTE_PREFIXES = [
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/complete-profile',
  '/oauth',
];

function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function MobileBottomNav() {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const [openSheetPath, setOpenSheetPath] = useState<string | null>(null);
  const [hasOpenedMore, setHasOpenedMore] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);

  const isMoreOpen = openSheetPath === pathname;

  const { logout } = useAuth();
  const { isAuthenticated, role: displayRole } = useAuthDisplay();
  const setTheme = useUIStore((state) => state.setTheme);
  const { t } = useTranslation();

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setIsDarkMode(root.classList.contains('dark'));
    });
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  if (isAuthRoute(pathname)) {
    return null;
  }

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  const dashboardHref = displayRole === 'admin' ? '/admin' : '/user';

  const primaryItems = [
    {
      key: 'home',
      label: 'Home',
      href: '/',
      icon: Home,
    },
    {
      key: 'explore',
      label: t('navbar.findHome'),
      href: '/properties',
      icon: Search,
    },
    isAuthenticated
      ? {
          key: 'messages',
          label: 'Messages',
          href: '/messages',
          icon: MessageSquare,
        }
      : {
          key: 'stays',
          label: t('footer.shortStays'),
          href: '/stays',
          icon: Calendar,
        },
    isAuthenticated
      ? {
          key: 'dashboard',
          label: t('navbar.dashboard'),
          href: dashboardHref,
          icon: LayoutDashboard,
        }
      : {
          key: 'account',
          label: t('navbar.signIn'),
          href: '/login',
          icon: User,
        },
  ];

  const handleOpenMore = () => {
    setHasOpenedMore(true);
    setOpenSheetPath(pathname);
  };

  const handleLogout = async () => {
    setOpenSheetPath(null);
    await logout();
    toast.success(t('navbar.signedOut'));
    router.push('/');
  };

  const moreLinks = [
    {
      href: '/resources',
      label: t('navbar.resources'),
      icon: BookOpen,
    },
    {
      href: '/stays',
      label: t('footer.shortStays'),
      icon: Calendar,
    },
    {
      href: '/sublet',
      label: t('footer.subletting'),
      icon: Building2,
    },
    {
      href: '/messages',
      label: 'Messages',
      icon: MessageSquare,
    },
    {
      href: '/settings',
      label: 'Settings',
      icon: Settings,
    },
  ];

  return (
    <>
      {/* Spacer so fixed bottom bar does not obscure page footer/actions on mobile */}
      <div className="h-16 md:hidden" aria-hidden="true" />

      <nav
        aria-label={t('navbar.mobileNavigation')}
        className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t border-white/15 bg-slate-950/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] shadow-2xl shadow-black/40"
      >
        <div className="flex items-stretch justify-around px-1">
          {primaryItems.map((item) => {
            const active = isActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex-1 flex flex-col items-center justify-center min-h-[56px] min-w-[44px] py-1.5 px-1 gap-1 text-[11px] font-medium transition-colors touch-manipulation active:scale-95 ${
                  active ? 'text-brass-300' : 'text-slate-300 hover:text-white'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-1/4 h-0.5 rounded-full bg-brass-400"
                  />
                )}
                <Icon
                  size={20}
                  aria-hidden="true"
                  className={active ? 'text-brass-400' : 'text-slate-300'}
                />
                <span className="truncate max-w-[72px] leading-tight">
                  {item.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={handleOpenMore}
            aria-expanded={isMoreOpen}
            aria-haspopup="dialog"
            aria-label="More navigation options"
            className={`relative flex-1 flex flex-col items-center justify-center min-h-[56px] min-w-[44px] py-1.5 px-1 gap-1 text-[11px] font-medium transition-colors touch-manipulation active:scale-95 ${
              isMoreOpen ? 'text-brass-300' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Menu size={20} aria-hidden="true" />
            <span className="truncate max-w-[72px] leading-tight">More</span>
          </button>
        </div>
      </nav>

      {hasOpenedMore && (
        <BottomSheet
          isOpen={isMoreOpen}
          onClose={() => setOpenSheetPath(null)}
          title={t('navbar.mobileNavigation')}
        >
          <div className="py-4 space-y-4">
            <div className="space-y-1">
              {moreLinks.map((link) => {
                const active = isActive(link.href);
                const Icon = link.icon;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpenSheetPath(null)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-3 min-h-[48px] px-4 py-3 rounded-xl text-sm font-medium transition-colors touch-manipulation ${
                      active
                        ? 'bg-white/10 text-white border border-white/15'
                        : 'text-blue-100/80 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{link.label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="pt-3 border-t border-white/10 space-y-3">
              <button
                type="button"
                onClick={() => setTheme(isDarkMode ? 'light' : 'dark')}
                aria-label={t(
                  isDarkMode ? 'theme.switchToLight' : 'theme.switchToDark',
                )}
                aria-pressed={isDarkMode}
                className="flex w-full items-center gap-3 min-h-[48px] rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-start text-sm font-medium text-white hover:bg-white/10 transition-colors touch-manipulation"
              >
                {isDarkMode ? (
                  <Sun size={18} aria-hidden="true" />
                ) : (
                  <Moon size={18} aria-hidden="true" />
                )}
                <span>
                  {t(isDarkMode ? 'theme.lightMode' : 'theme.darkMode')}
                </span>
              </button>

              <div className="px-1">
                <LanguageSwitcher />
              </div>

              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center justify-center gap-2 min-h-[48px] px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm font-medium hover:bg-rose-500/20 transition-colors touch-manipulation"
                >
                  <LogOut size={18} aria-hidden="true" />
                  <span>{t('navbar.signOut')}</span>
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Link
                    href="/login"
                    onClick={() => setOpenSheetPath(null)}
                    className="flex items-center justify-center min-h-[48px] px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm font-medium touch-manipulation"
                  >
                    {t('navbar.signIn')}
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setOpenSheetPath(null)}
                    className="flex items-center justify-center min-h-[48px] px-4 py-3 rounded-xl bg-brass-500 hover:bg-brass-400 text-ink-950 text-sm font-semibold touch-manipulation"
                  >
                    {t('navbar.getStarted')}
                  </Link>
                </div>
              )}
            </div>
          </div>
        </BottomSheet>
      )}
    </>
  );
}

export default MobileBottomNav;
