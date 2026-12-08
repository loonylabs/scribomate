'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { X, Radio, ShoppingCart, Settings, BookOpen } from 'lucide-react';
import { ThemeToggle } from '@/components/shared/settings';
import { cn } from '@/lib/utils/cn';
import { useProtectedNavigation } from '@/lib/hooks/useProtectedNavigation';
import { useHydrated } from '@/lib/hooks/useHydrated';
import { PublicLocaleSwitcher } from '@/components/i18n/PublicLocaleSwitcher';
import { extractLocaleFromPath, isLocaleSwitchingEnabled, isMarketingPath, localizedHref } from '@/lib/i18n/locale';
import { usePricingOfflineDisabled } from '@/lib/hooks/pwa/usePricingOfflineDisabled';

interface MobileHeaderDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileHeaderDrawer({ isOpen, onClose }: MobileHeaderDrawerProps) {
  const { t, i18n } = useTranslation();
  const pathname = usePathname();
  const isHydrated = useHydrated();
  const { navigateProtected } = useProtectedNavigation();
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  const currentLocale = extractLocaleFromPath(pathname);
  const navHref = (path: string): string =>
    isMarketingPath(path) ? localizedHref(path, currentLocale) : path;
  const showPublicSwitcher = isMarketingPath(pathname);
  const pricing = usePricingOfflineDisabled();

  const toggleLanguage = () => {
    const newLang = i18n.language === 'de' ? 'en' : 'de';
    i18n.changeLanguage(newLang);
  };

  const handleNav = (action: () => void) => {
    action();
    onClose();
  };

  if (!mounted) return null;

  return createPortal(
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[55] bg-black/40 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Drawer panel */}
      <div
        className={cn(
          'fixed top-3 right-3 w-72 z-[60] bg-panel border border-border rounded-2xl flex flex-col md:hidden shadow-xl',
          'transition-all duration-200 ease-out origin-top-right',
          isOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
        )}
        aria-modal="true"
        role="dialog"
        aria-labelledby="mobile-menu-title"
      >
        {/* Drawer header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <span id="mobile-menu-title" className="text-sm font-semibold text-text-primary uppercase tracking-wider">
            {isHydrated ? t('nav.menu', 'Menu') : ''}
          </span>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full border border-border bg-highlight text-text-muted hover:text-text-primary hover:border-violet-500/50 transition-all duration-200"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Drawer content */}
        <div className="flex flex-col gap-1 p-4 flex-1 overflow-y-auto">
          {/* Language + Theme row */}
          <div className="flex items-center justify-between px-3 py-2.5 rounded-lg">
            <span className="text-sm text-text-secondary">
              {isHydrated ? t('nav.language', 'Language') : ''}
            </span>
            <div className="flex items-center gap-3">
              {!isLocaleSwitchingEnabled() ? null : showPublicSwitcher ? (
                <span onClick={onClose}>
                  <PublicLocaleSwitcher compact />
                </span>
              ) : (
                <button
                  onClick={toggleLanguage}
                  aria-label={t('nav.language', 'Language')}
                  className="px-3 py-1.5 rounded-full border border-border bg-highlight text-text-muted font-bold text-[10px] tracking-widest hover:text-text-primary hover:border-violet-500/50 transition-all duration-300 cursor-pointer outline-none min-w-[48px] text-center"
                >
                  {isHydrated ? (i18n.language?.toLowerCase().startsWith('de') ? 'DE' : 'EN') : ''}
                </button>
              )}
              <ThemeToggle compact />
            </div>
          </div>

          <div className="my-2 border-t border-border" />

          {/* Navigation links */}
          <Link
            href={navHref('/channels')}
            onClick={onClose}
            className={cn(
              'flex items-center gap-3 px-3 py-3 rounded-lg transition-all duration-200',
              pathname.includes('/channels')
                ? 'bg-violet-500/10 text-violet-500 border border-violet-500/30'
                : 'text-text-secondary hover:bg-highlight-hover hover:text-text-primary'
            )}
          >
            <Radio className="w-4 h-4 flex-shrink-0" />
            <span className="text-sm font-medium">
              {isHydrated ? t('nav.channels', 'Channels') : 'Channels'}
            </span>
          </Link>

          <Link
            href={navHref('/blog')}
            onClick={onClose}
            className={cn(
              'flex items-center gap-3 px-3 py-3 rounded-lg transition-all duration-200',
              pathname.includes('/blog')
                ? 'bg-violet-500/10 text-violet-500 border border-violet-500/30'
                : 'text-text-secondary hover:bg-highlight-hover hover:text-text-primary'
            )}
          >
            <BookOpen className="w-4 h-4 flex-shrink-0" />
            <span className="text-sm font-medium">
              {isHydrated ? t('nav.blog', 'Blog') : 'Blog'}
            </span>
          </Link>

          <Link
            href={navHref('/pricing')}
            onClick={(e) => {
              if (pricing.onClickIfBlocked(e)) return;
              onClose();
            }}
            aria-disabled={pricing.disabled || undefined}
            className={cn(
              'flex items-center gap-3 px-3 py-3 rounded-lg text-text-secondary hover:bg-highlight-hover hover:text-text-primary transition-all duration-200',
              pricing.disabled && 'opacity-50 cursor-not-allowed',
            )}
          >
            <ShoppingCart className="w-4 h-4 flex-shrink-0" />
            <span className="text-sm font-medium">
              {isHydrated ? t('common.pricing', 'Pricing') : 'Pricing'}
            </span>
          </Link>

          <button
            onClick={() => handleNav(() => navigateProtected('/settings'))}
            className="flex items-center gap-3 px-3 py-3 rounded-lg text-text-secondary hover:bg-highlight-hover hover:text-text-primary transition-all duration-200 w-full text-left"
          >
            <Settings className="w-4 h-4 flex-shrink-0" />
            <span className="text-sm font-medium">
              {isHydrated ? t('settings.title', 'Settings') : 'Settings'}
            </span>
          </button>

        </div>
      </div>
    </>,
    document.body
  );
}
