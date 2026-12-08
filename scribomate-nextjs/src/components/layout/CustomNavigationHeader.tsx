'use client';

// src/components/layout/CustomNavigationHeader.tsx
import React, { useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Menu, Radio, Settings, ShoppingCart } from 'lucide-react';
import { MobileHeaderDrawer } from './MobileHeaderDrawer';
import { ThemeToggle } from '@/components/shared/settings';
import { ProfileButton } from '@/components/shared/ProfileButton';
import { useHydrated } from '@/lib/hooks/useHydrated';
import { useProtectedNavigation } from '@/lib/hooks/useProtectedNavigation';
import { isLocalSupabase } from '@/lib/config/environment.config';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { cn } from '@/lib/utils/cn';
import { PublicLocaleSwitcher } from '@/components/i18n/PublicLocaleSwitcher';
import { extractLocaleFromPath, isLocaleSwitchingEnabled, isMarketingPath, localizedHref, stripLocaleFromPath } from '@/lib/i18n/locale';
import { usePricingOfflineDisabled } from '@/lib/hooks/pwa/usePricingOfflineDisabled';

export interface CustomNavigationHeaderProps {
  /** Override automatic back button detection */
  showBackButton?: boolean;
  /** Custom back handler (overrides config target) */
  onBack?: () => void;
}

/**
 * Back button configuration for paths.
 * - If target is undefined: uses router.back()
 * - If target is a string: uses router.push(target)
 */
interface BackButtonConfig {
  /** Optional target path. If not provided, uses router.back() */
  target?: string;
}

/**
 * Centralized back button configuration.
 * Maps path prefixes to their back navigation behavior.
 */
const BACK_BUTTON_CONFIG: Record<string, BackButtonConfig> = {
  // Settings pages - use browser back (Settings hub is entry point)
  '/settings': {},

  // Legal pages - explicit target so back works even without browser history
  '/imprint': { target: '/' },
  '/privacy': { target: '/' },
  '/terms': { target: '/' },
  '/legal': { target: '/' },
  '/faq': { target: '/' },

  // Other pages with header - use browser back
  '/pricing': {},
  '/credit-packages': {},
  '/credit-promo': {},

  // Admin pages - use browser back
  '/admin/beta-users': {},
  '/admin/partners': {},
  '/admin/commissions': {},
  '/admin/payouts': {},
  '/admin/cms': {},
  '/admin/coupons': {},
  '/admin/audio-assets': {},

  // Mira Cards pages with header - use browser back
  '/mira-cards': {},
  '/mira-cards/pack': {},
  '/mira-cards/deck': {},
  '/mira-cards/tonight': {},
  '/mira-cards/builder': {},

  // Whiteboard pages with header - use browser back
  '/whiteboard/strategy-selection': {},
  '/whiteboard/wild-ideas': {},
  '/whiteboard/decomposition': {},

  // Plot Management
  '/plot-management': { target: '/' },

  // Collections (detail pages → back to plot management)
  '/collections': { target: '/plot-management' },

  // Flow pages
  '/mode-type-selection': {},
  '/login': { target: '/' },

  // Admin dashboard - back to home
  '/admin': { target: '/' },

  // Channels pages - public content
  '/channels': {},

  // Marketing content pages
  '/about': { target: '/' },
  '/blog': {},
};

/**
 * Find matching back button config for current pathname.
 * Checks exact match first, then prefix match.
 */
function getBackButtonConfig(pathname: string): BackButtonConfig | null {
  // Exact match first
  if (BACK_BUTTON_CONFIG[pathname]) {
    return BACK_BUTTON_CONFIG[pathname];
  }

  // Prefix match (for nested routes like /settings/account, /admin/partners/[id])
  for (const path of Object.keys(BACK_BUTTON_CONFIG)) {
    if (pathname.startsWith(path + '/')) {
      return BACK_BUTTON_CONFIG[path];
    }
  }

  return null;
}

export const CustomNavigationHeader: React.FC<CustomNavigationHeaderProps> = ({
  showBackButton: showBackButtonProp,
  onBack
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const { t, i18n } = useTranslation();
  const isHydrated = useHydrated();
  const { navigateProtected } = useProtectedNavigation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Marketing-Pages prefix every nav-link with the current URL-locale; App-Pages
  // keep their unprefixed paths (locale only matters for SEO-indexed routes).
  const currentLocale = extractLocaleFromPath(pathname);
  const navHref = (path: string): string =>
    isMarketingPath(path) ? localizedHref(path, currentLocale) : path;

  const pricing = usePricingOfflineDisabled();

  const toggleLanguage = () => {
    const newLang = i18n.language === 'de' ? 'en' : 'de';
    i18n.changeLanguage(newLang);
  };

  // Get back button config for current path (strip locale prefix so /en/imprint matches /imprint)
  const backButtonConfig = getBackButtonConfig(stripLocaleFromPath(pathname));

  // Determine if we should show back button
  const showBackButton = showBackButtonProp ?? (backButtonConfig !== null);

  const handleBack = () => {
    if (onBack) {
      // Custom handler takes priority
      onBack();
    } else if (backButtonConfig?.target) {
      // Config specifies explicit target — localize marketing targets (e.g. '/' → '/en')
      router.push(navHref(backButtonConfig.target));
    } else {
      // Default: browser back
      router.back();
    }
  };

  return (
    <header className="glass border-b border-border/40 backdrop-blur-xl z-50 bg-background/80 flex-shrink-0">
      <nav className={cn('container mx-auto py-1.5 relative', showBackButton ? 'px-3 md:px-6' : 'px-6')}>
        <div className="flex justify-between items-center">
          {/* Left side: Back button + Logo */}
          <div className={cn('flex items-center', showBackButton ? 'gap-2 md:gap-6' : 'gap-6')}>
            {showBackButton && (
              <button
                onClick={handleBack}
                className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-highlight text-text-secondary font-medium hover:text-text-primary hover:border-violet-500/50 transition-all duration-300 cursor-pointer outline-none group"
              >
                <ArrowLeft className="w-4 h-4 transform group-hover:-translate-x-1 transition-transform" />
                <span className="hidden md:inline text-xs uppercase tracking-wider">{isHydrated ? t('common.back') : ''}</span>
              </button>
            )}

            {/* Logo/Title */}
            <Link
              href="/"
              className="flex items-center gap-2 hover:opacity-80 transition-opacity duration-300"
              aria-label="Scribomate"
            >
              <svg width="24" height="24" viewBox="0 0 32 32" fill="none" className={cn("flex-shrink-0", showBackButton && "hidden md:block")} aria-hidden="true">
                <path d="M4 8C4 8 6 7 10 7C14 7 16 8 16 8V26C16 26 14 25 10 25C6 25 4 26 4 26V8Z" fill="#7c3aed" />
                <path d="M28 8C28 8 26 7 22 7C18 7 16 8 16 8V26C16 26 18 25 22 25C26 25 28 26 28 26V8Z" fill="#a78bfa" />
                <path d="M16 8.1L16 25.6" stroke="#5b21b6" strokeWidth="0.8" strokeLinecap="round" />
                <path d="M25 3L25.9 6.2L29 7L25.9 7.8L25 11L24.1 7.8L21 7L24.1 6.2Z" fill="#3eddc8" />
              </svg>
              <span className="text-2xl font-serif font-bold bg-gradient-to-b from-gray-900 to-gray-600 dark:from-white dark:to-zinc-400 bg-clip-text text-transparent">
                Scribomate
              </span>
            </Link>

            {/* Local Development Indicator */}
            {isLocalSupabase() && (
              <RichTooltip content="Connected to local Supabase (127.0.0.1)" size="compact">
                <span
                  className="ml-1.5 w-4 h-4 flex items-center justify-center text-[9px] font-bold bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30 rounded-full flex-shrink-0"
                >
                  L
                </span>
              </RichTooltip>
            )}
          </div>

          {/* Desktop: all icons (md+) */}
          <div className="hidden md:flex items-center gap-5">
            {/* Language Toggle —
                public Marketing-pages: real <Link>-navigation (SEO-visible, URL changes).
                App pages: client-side i18n toggle (cookie-based, instant UI swap). */}
            {!isLocaleSwitchingEnabled() ? null : isMarketingPath(pathname) ? (
              <PublicLocaleSwitcher compact />
            ) : (
              <button
                onClick={toggleLanguage}
                aria-label={t('nav.language', 'Language')}
                className="px-3 py-1.5 rounded-full border border-border bg-highlight text-text-muted font-bold text-[10px] tracking-widest hover:text-text-primary hover:border-violet-500/50 transition-all duration-300 cursor-pointer outline-none min-w-[48px]"
              >
                {isHydrated ? (i18n.language?.toLowerCase().startsWith('de') ? 'DE' : 'EN') : ''}
              </button>
            )}

            {/* Theme Toggle */}
            <ThemeToggle />

            {/* Action Buttons Container */}
            <div className="flex items-center gap-2">
              <Link
                href={navHref('/channels')}
                className={cn(
                  'p-2 rounded-full border transition-all duration-300',
                  pathname.includes('/channels')
                    ? 'border-violet-500/50 bg-violet-500/10 text-violet-500'
                    : 'border-border bg-highlight text-text-muted hover:text-violet-500 hover:border-violet-500/50'
                )}
                title={isHydrated ? t('nav.channels', 'Channels') : undefined}
              >
                <Radio className="w-4 h-4" />
              </Link>

              <Link
                href={navHref('/blog')}
                className={cn(
                  'p-2 rounded-full border transition-all duration-300',
                  pathname.includes('/blog')
                    ? 'border-violet-500/50 bg-violet-500/10 text-violet-500'
                    : 'border-border bg-highlight text-text-muted hover:text-violet-500 hover:border-violet-500/50'
                )}
                title={isHydrated ? t('nav.blog', 'Blog') : undefined}
              >
                <BookOpen className="w-4 h-4" />
              </Link>

              <Link
                href={navHref('/pricing')}
                onClick={(e) => pricing.onClickIfBlocked(e)}
                aria-disabled={pricing.disabled || undefined}
                className={cn(
                  'p-2 rounded-full border transition-all duration-300',
                  pathname.includes('/pricing') || pathname.includes('/credit')
                    ? 'border-violet-500/50 bg-violet-500/10 text-violet-500'
                    : 'border-border bg-highlight text-text-muted hover:text-violet-500 hover:border-violet-500/50',
                  pricing.disabled && 'opacity-50 cursor-not-allowed',
                )}
                title={isHydrated ? t('common.pricing') : undefined}
              >
                <ShoppingCart className="w-4 h-4" />
              </Link>

              <button
                onClick={() => navigateProtected('/settings')}
                className={cn(
                  'p-2 rounded-full border transition-all duration-300',
                  pathname.startsWith('/settings')
                    ? 'border-violet-500/50 bg-violet-500/10 text-violet-500'
                    : 'border-border bg-highlight text-text-muted hover:text-text-primary hover:border-violet-500/50'
                )}
                title={isHydrated ? t('settings.title') : undefined}
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>

            {/* Profile Button */}
            <ProfileButton />
          </div>

          {/* Mobile: ProfileButton + Hamburger (< md) */}
          <div className="flex md:hidden items-center gap-2">
            <ProfileButton />
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 rounded-lg border border-border bg-highlight text-text-muted hover:text-text-primary hover:border-violet-500/50 transition-all duration-300"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>

          {/* Mobile Drawer */}
          <MobileHeaderDrawer isOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
        </div>
      </nav>
    </header>
  );
};

export default CustomNavigationHeader;
