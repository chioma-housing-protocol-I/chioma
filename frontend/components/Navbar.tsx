'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import Logo from '@/components/Logo';
import {
  Menu,
  X,
  User,
  LogOut,
  LayoutDashboard,
  ChevronDown,
  Moon,
  Sun,
} from 'lucide-react';
import { NAV_LINKS } from '@/constants/navigation';
import { useAuth } from '@/store/authStore';
import { useAuthDisplay } from '@/store/useAuthDisplay';
import { useUIStore } from '@/store/ui-store';
import toast from 'react-hot-toast';
import { useTranslation } from '@/lib/i18n';
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher';

const WalletConnectButton = dynamic(
  () => import('@/components/auth/WalletConnectButton'),
  { ssr: false, loading: () => <div className="px-6 py-2.5" /> },
);

interface NavbarProps {
  theme?: 'light' | 'dark';
}

const Navbar = ({ theme = 'dark' }: NavbarProps) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuPath, setMobileMenuPath] = useState<string | null>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const pathname = usePathname();
  const isMobileMenuOpen = mobileMenuPath === pathname;
  const setIsMobileMenuOpen = (open: boolean) =>
    setMobileMenuPath(open ? pathname : null);
  const router = useRouter();
  const themePreference = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const { walletAddress, user, logout } = useAuth();
  const {
    isAuthenticated,
    firstName: displayFirstName,
    lastName: displayLastName,
    role: displayRole,
  } = useAuthDisplay();
  const userMenuRef = useRef<HTMLDivElement>(null);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const { t } = useTranslation();

  void theme;

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    const handleScroll = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => setIsScrolled(window.scrollY > 20), 100);
    };
    window.addEventListener('scroll', handleScroll);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuPath(null);
        mobileToggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(e.target as Node)
      ) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setIsDarkMode(root.classList.contains('dark'));
    });
    setIsDarkMode(root.classList.contains('dark'));
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  const handleLogout = async () => {
    setIsUserMenuOpen(false);
    await logout();
    toast.success(t('navbar.signedOut'));
    router.push('/');
  };

  const dashboardHref = displayRole === 'admin' ? '/admin' : '/user';

  const renderThemeToggle = (className: string) => (
    <button
      type="button"
      onClick={() => setTheme(isDarkMode ? 'light' : 'dark')}
      aria-label={t(isDarkMode ? 'theme.switchToLight' : 'theme.switchToDark')}
      aria-pressed={isDarkMode}
      className={className}
    >
      {isDarkMode ? (
        <Sun size={16} aria-hidden="true" />
      ) : (
        <Moon size={16} aria-hidden="true" />
      )}
      <span>{t(isDarkMode ? 'theme.lightMode' : 'theme.darkMode')}</span>
    </button>
  );

  return (
    <header
      className={`top-0 left-0 right-0 z-50 transition-all duration-300 sticky ${
        isScrolled
          ? 'backdrop-blur-xl bg-slate-950/95 border-b border-white/20 py-2 shadow-xl shadow-black/20'
          : 'bg-transparent py-3'
      }`}
      suppressHydrationWarning
    >
      <nav
        className="container mx-auto px-4 sm:px-6 flex items-center justify-between"
        aria-label={t('navbar.mainNavigation')}
      >
        <Logo
          size="md"
          textClassName="text-xl font-bold text-white tracking-tight"
        />

        <div className="hidden md:flex items-center space-x-8">
          {NAV_LINKS.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.name}
                href={link.href}
                className={`relative text-sm font-medium transition-colors ${
                  active ? 'text-white' : 'text-blue-200/80 hover:text-white'
                }`}
              >
                {t(link.labelKey)}
                {active && (
                  <span className="absolute -bottom-1 left-0 right-0 h-0.5 bg-blue-400 rounded-full" />
                )}
              </Link>
            );
          })}
        </div>

        <div className="hidden md:flex items-center space-x-3">
          <LanguageSwitcher />
          {isAuthenticated ? (
            <>
              {walletAddress && (
                <div className="px-3 py-1.5 rounded-lg bg-green-500/20 border border-green-500/50">
                  <p className="text-xs text-green-200 font-mono">
                    {walletAddress.slice(0, 6)}…{walletAddress.slice(-4)}
                  </p>
                </div>
              )}

              <div className="relative" ref={userMenuRef}>
                <button
                  onClick={() => setIsUserMenuOpen((v) => !v)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all"
                  aria-expanded={isUserMenuOpen}
                  aria-haspopup="true"
                >
                  <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                    {displayFirstName ? (
                      displayFirstName[0].toUpperCase()
                    ) : (
                      <User size={14} />
                    )}
                  </div>
                  <span className="text-sm text-white font-medium max-w-[100px] truncate">
                    {displayFirstName}
                  </span>
                  <ChevronDown
                    size={14}
                    className={`text-blue-300/60 transition-transform ${isUserMenuOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {isUserMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-52 bg-slate-900 border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-white/10">
                      <p className="text-sm font-semibold text-white truncate">
                        {displayFirstName} {displayLastName}
                      </p>
                      <p className="text-xs text-blue-300/50 truncate mt-0.5">
                        {user?.email}
                      </p>
                    </div>
                    <div className="p-2">
                      <Link
                        href={dashboardHref}
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-blue-200 hover:bg-white/5 hover:text-white transition-colors"
                      >
                        <LayoutDashboard size={15} />
                        {t('navbar.dashboard')}
                      </Link>
                      {renderThemeToggle(
                        'w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-blue-200 hover:bg-white/5 hover:text-white transition-colors',
                      )}
                      <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <LogOut size={15} />
                        {t('navbar.signOut')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {renderThemeToggle(
                'flex items-center gap-2 px-3 py-2 text-sm font-medium text-blue-200 hover:text-white transition-colors',
              )}
              <Link
                href="/login"
                className="px-4 py-2 text-sm font-medium text-blue-200 hover:text-white transition-colors"
              >
                {t('navbar.signIn')}
              </Link>
              <Link
                href="/signup"
                className="px-5 py-2 text-sm font-semibold bg-brass-500 hover:bg-brass-400 text-ink-950 rounded-xl transition-colors"
              >
                {t('navbar.getStarted')}
              </Link>
              {!walletAddress && (
                <WalletConnectButton
                  className="px-4 py-2 text-sm"
                  buttonText={t('navbar.connectWallet')}
                />
              )}
            </>
          )}
        </div>

        {/* Mobile Menu Button */}
        <button
          ref={mobileToggleRef}
          type="button"
          className="md:hidden p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center -mr-1 rounded-lg hover:bg-white/10 transition-colors text-white touch-manipulation active:scale-95"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          aria-label={t('navbar.toggleMenu')}
          aria-expanded={isMobileMenuOpen}
          aria-controls="mobile-menu"
        >
          {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </nav>

      {/* Mobile Navigation Backdrop */}
      {isMobileMenuOpen && (
        <div
          aria-hidden="true"
          data-testid="mobile-menu-backdrop"
          onClick={() => setIsMobileMenuOpen(false)}
          className="md:hidden fixed inset-0 top-full h-dvh bg-black/50 backdrop-blur-xs z-40"
        />
      )}

      {/* Mobile Navigation Drawer */}
      {isMobileMenuOpen && (
        <nav
          id="mobile-menu"
          className="md:hidden absolute top-full left-0 right-0 z-50 backdrop-blur-xl bg-slate-950/98 border-b border-white/20 shadow-xl shadow-black/20 max-h-[calc(100dvh-4rem)] overflow-y-auto"
          aria-label={t('navbar.mobileNavigation')}
        >
          <div className="flex flex-col p-4 sm:p-6 space-y-2">
            {NAV_LINKS.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.name}
                  href={link.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center min-h-[48px] px-4 py-3 rounded-xl text-base font-medium transition-colors touch-manipulation ${
                    active
                      ? 'bg-white/10 text-white'
                      : 'text-blue-200/80 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {t(link.labelKey)}
                </Link>
              );
            })}

            {renderThemeToggle(
              'flex w-full items-center gap-3 min-h-[48px] rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-left text-sm font-medium text-white touch-manipulation',
            )}

            <LanguageSwitcher />

            <div className="pt-4 flex flex-col space-y-3 border-t border-white/10">
              {isAuthenticated ? (
                <>
                  <Link
                    href={dashboardHref}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex items-center gap-2 px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm font-medium"
                  >
                    <LayoutDashboard size={16} />
                    {t('navbar.dashboard')}
                  </Link>
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      handleLogout();
                    }}
                    className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm font-medium"
                  >
                    <LogOut size={16} />
                    {t('navbar.signOut')}
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm font-medium text-center"
                  >
                    {t('navbar.signIn')}
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="px-4 py-3 rounded-xl bg-brass-500 text-ink-950 text-sm font-semibold text-center"
                  >
                    {t('navbar.getStarted')}
                  </Link>
                  <div onClick={() => setIsMobileMenuOpen(false)}>
                    <WalletConnectButton
                      className="w-full px-6 py-3"
                      buttonText={t('navbar.connectWallet')}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
};

export default Navbar;
