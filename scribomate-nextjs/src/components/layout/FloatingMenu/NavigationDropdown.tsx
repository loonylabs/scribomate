'use client';

// src/components/layout/FloatingMenu/NavigationDropdown.tsx
/**
 * Dropdown menu for FloatingMenu navigation
 *
 * Features:
 * - Dynamic navigation items based on current route
 * - Hides current page from menu (no redundant items)
 * - Shows Section Creator when available (in Book Creator)
 * - Dark/Light Mode Toggle
 * - Language Selector
 * - Credits display
 */

import React, { useEffect } from 'react';
import {
  CreditCard,
  Sun,
  Moon,
  Languages,
  Loader2,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from '@/lib/contexts/ThemeContext';
import { useTranslation } from 'react-i18next';
import { useQuota } from '@/lib/hooks/useQuota';
import { extractLocaleFromPath, localizedHref } from '@/lib/i18n/locale';
import { cn } from '@/lib/utils';
import { useFloatingMenuNavigation, type NavItem } from '../hooks/useFloatingMenuNavigation';
import { useSectionCreatorAvailability } from '../hooks/useSectionCreatorAvailability';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { useOfflineGuardedNavigate } from '@/lib/hooks/pwa/useOfflineGuardedNavigate';
import { usePricingOfflineDisabled } from '@/lib/hooks/pwa/usePricingOfflineDisabled';
import { usePwaT } from '@/lib/i18n/pwaFallback';

export interface NavigationDropdownProps {
  visible: boolean;
  onClose: () => void;
  anchorPosition?: { x: number; y: number };
  whiteboardOrigin?: boolean;
}

export const NavigationDropdown: React.FC<NavigationDropdownProps> = ({
  visible,
  onClose,
  anchorPosition = { x: 16, y: 60 },
  whiteboardOrigin = false,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const currentLocale = extractLocaleFromPath(pathname ?? '/');
  const { isDarkMode, toggleTheme } = useTheme();
  const { t } = useTranslation();
  const tPwa = usePwaT();

  // Fetch user quota
  const { credits, isLoading: isLoadingQuota, refresh: refreshQuota } = useQuota();

  // Offline-state for gating marketing-link (Pricing)
  const { isOnline } = useOnlineStatus();
  const navigateGuarded = useOfflineGuardedNavigate();
  const pricing = usePricingOfflineDisabled();

  // Get active book ID and world ID for URL-based navigation
  const { getActiveBookId, data } = useScribomateBookStorage();
  const bookId = getActiveBookId();
  const bookWorldId = data?.book?.worldId;

  // Get series world ID for Series Manager navigation
  const { currentSeries } = useSeries();
  const seriesWorldId = currentSeries?.worldId;

  // Use book worldId for Book/Section Creator, series worldId for Series Manager
  const worldId = bookWorldId || seriesWorldId;

  // Check Section Creator availability
  const { canAccess: canAccessSectionCreator } = useSectionCreatorAvailability();

  // Get dynamic navigation items
  const { items: navItems, backItem } = useFloatingMenuNavigation({
    canAccessSectionCreator,
    whiteboardOrigin,
    bookId,
    worldId,
  });

  // Refresh quota when dropdown opens
  useEffect(() => {
    if (visible) {
      refreshQuota();
    }
  }, [visible, refreshQuota]);

  const handleNavigate = (path: string) => {
    onClose();
    setTimeout(() => {
      router.push(path);
    }, 150);
  };

  // Get current language (and i18n instance for language change)
  const { i18n } = useTranslation();

  const handleLanguageChange = (lang: 'en' | 'de') => {
    i18n.changeLanguage(lang);
  };

  if (!visible) return null;

  /**
   * Render a navigation item button
   */
  const renderNavItem = (item: NavItem) => {
    const Icon = item.icon;
    const isBack = item.variant === 'back';
    const isHighlighted = item.variant === 'highlighted';

    // Add data-feature attribute for Judy beacons
    // Maps nav item IDs to their beacon feature identifiers
    const featureId =
      item.id === 'whiteboard' ? 'whiteboard' :
      item.id === 'book-creator' ? 'book-creator' :
      item.id === 'mira-cards' ? 'mira-cards' :
      item.id === 'section-creator' ? 'section-creator' :
      undefined;

    return (
      <button
        key={item.id}
        onClick={() => handleNavigate(item.path)}
        data-feature={featureId}
        className={cn(
          'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors',
          isBack
            ? 'text-primary hover:bg-highlight-hover'
            : isHighlighted
            ? 'text-mint-600 hover:bg-highlight-hover'
            : 'text-text-primary hover:bg-highlight-hover'
        )}
      >
        <Icon
          className={cn(
            'w-5 h-5',
            isBack
              ? 'text-violet-500'
              : isHighlighted
              ? 'text-cyan-500'
              : 'text-violet-500'
          )}
        />
        <span className="text-sm font-medium">
          {t(item.labelKey, item.labelDefault)}
        </span>
      </button>
    );
  };

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-40" onClick={onClose} />

      {/* Dropdown */}
      <div
        className="fixed z-50 bg-panel rounded-xl shadow-2xl border-2 border-border p-2 min-w-[240px] backdrop-blur-md"
        style={{
          left: `${anchorPosition.x}px`,
          top: `${anchorPosition.y}px`,
          WebkitBackdropFilter: 'blur(12px)',
          backdropFilter: 'blur(12px)',
        }}
      >
        {/* Credits Display — click navigates to pricing */}
        <button
          onClick={() => {
            onClose();
            if (pricing.onClickIfBlocked()) return;
            navigateGuarded(localizedHref('/pricing', currentLocale));
          }}
          aria-disabled={pricing.disabled || undefined}
          title={
            pricing.disabled
              ? tPwa('pwa.offline.disabled.pricingUnavailable')
              : !isOnline
                ? tPwa('pwa.offline.disabled.navigation')
                : undefined
          }
          className={cn(
            'w-full text-left px-3 py-2.5 rounded-lg bg-highlight mb-2 flex items-center gap-3 hover:bg-highlight-hover transition-colors cursor-pointer',
            !isOnline && 'opacity-60',
            pricing.disabled && 'opacity-50 cursor-not-allowed',
          )}
        >
          <CreditCard className="w-5 h-5 text-violet-500" />
          {isLoadingQuota ? (
            <div className="flex items-center gap-2 flex-1">
              <Loader2 className="w-4 h-4 animate-spin text-violet-500" />
              <span className="text-sm font-semibold text-text-muted">
                {t('common.loading', 'Loading...')}
              </span>
            </div>
          ) : credits ? (
            <span className="text-sm font-semibold text-text-primary flex-1">
              {credits.remainingCredits} {t('common.credits', 'credits')}
            </span>
          ) : null}
        </button>
        <div className="h-px bg-border my-2" />

        {/* Back Navigation Item (if applicable) */}
        {backItem && (
          <>
            {renderNavItem(backItem)}
            <div className="h-px bg-border my-2" />
          </>
        )}

        {/* Dynamic Navigation Items */}
        {navItems.map((item) => renderNavItem(item))}

        <div className="h-px bg-border my-2" />

        {/* Theme Selector */}
        <div className="px-3 py-2.5">
          <div className="flex items-center gap-3 mb-2">
            {isDarkMode ? (
              <Moon className="w-5 h-5 text-primary" />
            ) : (
              <Sun className="w-5 h-5 text-primary" />
            )}
            <span className="text-sm font-medium text-text-primary">
              {t('floatingMenu.theme', 'Theme')}
            </span>
          </div>
          <div className="flex gap-2 ml-8">
            <button
              onClick={() => {
                if (isDarkMode) toggleTheme();
              }}
              className={cn(
                'flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 flex items-center justify-center gap-1.5',
                !isDarkMode
                  ? 'bg-gradient-to-r from-primary to-mint-500 text-white shadow-md'
                  : 'bg-highlight text-text-secondary hover:bg-highlight-hover'
              )}
            >
              <Sun className="w-3 h-3" /> {t('floatingMenu.themeLight', 'Light')}
            </button>
            <button
              onClick={() => {
                if (!isDarkMode) toggleTheme();
              }}
              className={cn(
                'flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 flex items-center justify-center gap-1.5',
                isDarkMode
                  ? 'bg-gradient-to-r from-primary to-mint-500 text-white shadow-md'
                  : 'bg-highlight text-text-secondary hover:bg-highlight-hover'
              )}
            >
              <Moon className="w-3 h-3" /> {t('floatingMenu.themeDark', 'Dark')}
            </button>
          </div>
        </div>

        <div className="h-px bg-border my-2" />

        {/* Language Selector */}
        <div className="px-3 py-2.5">
          <div className="flex items-center gap-3 mb-2">
            <Languages className="w-5 h-5 text-primary" />
            <span className="text-sm font-medium text-text-primary">
              {t('floatingMenu.language', 'Language')}
            </span>
          </div>
          <div className="flex gap-2 ml-8">
            <button
              onClick={() => handleLanguageChange('en')}
              className={cn(
                'flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200',
                i18n.language === 'en'
                  ? 'bg-gradient-to-r from-primary to-mint-500 text-white shadow-md'
                  : 'bg-highlight text-text-secondary hover:bg-highlight-hover'
              )}
            >
              {t('floatingMenu.languageEn', 'EN')}
            </button>
            <button
              onClick={() => handleLanguageChange('de')}
              className={cn(
                'flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200',
                i18n.language === 'de'
                  ? 'bg-gradient-to-r from-primary to-mint-500 text-white shadow-md'
                  : 'bg-highlight text-text-secondary hover:bg-highlight-hover'
              )}
            >
              {t('floatingMenu.languageDe', 'DE')}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default NavigationDropdown;
