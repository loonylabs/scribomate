'use client';

// src/components/shared/ProfileButton.tsx
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CreditCard, Loader2, LogIn, LogOut } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useQuotaOptional } from '@/lib/contexts/QuotaContext';
import { useHydrated } from '@/lib/hooks/useHydrated';
import { extractLocaleFromPath, localizedHref } from '@/lib/i18n/locale';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { LoginModal } from './LoginModal';
import { usePricingOfflineDisabled } from '@/lib/hooks/pwa/usePricingOfflineDisabled';

interface ProfileButtonProps {
  compact?: boolean;
  className?: string;
}

export const ProfileButton: React.FC<ProfileButtonProps> = ({
  compact = false,
  className
}) => {
  const { t } = useTranslation();
  const { user, isAuthenticated, signOut, displayName } = useAuth();
  const isHydrated = useHydrated();
  const [showDropdown, setShowDropdown] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);

  const router = useRouter();
  const pathname = usePathname();
  const currentLocale = extractLocaleFromPath(pathname ?? '/');
  const quota = useQuotaOptional();
  const credits = quota?.credits ?? null;
  const isLoadingQuota = quota?.isLoading ?? false;
  const refreshQuota = quota?.refresh;
  const pricing = usePricingOfflineDisabled();

  useEffect(() => {
    if (showDropdown && refreshQuota) {
      refreshQuota();
    }
  }, [showDropdown, refreshQuota]);

  const handleCreditsClick = () => {
    setShowDropdown(false);
    if (pricing.onClickIfBlocked()) return;
    router.push(localizedHref('/pricing', currentLocale));
  };

  const handleSignIn = () => {
    // Open login modal with TOS acceptance (§ 305 BGB compliance)
    setShowLoginModal(true);
  };

  if (!isAuthenticated) {
    return (
      <>
        <RichTooltip content={isHydrated ? t('common.login') : ''} size="compact">
          <button
            data-testid="login-button"
            aria-label={t('common.login', 'Login')}
            onClick={handleSignIn}
            className={cn(
              'p-2 rounded-full border border-border bg-highlight',
              'text-text-muted hover:text-violet-500 hover:border-violet-500/50',
              'transition-all duration-300 cursor-pointer outline-none',
              className
            )}
          >
            <LogIn className="w-4 h-4" />
          </button>
        </RichTooltip>
        <LoginModal
          isOpen={showLoginModal}
          onClose={() => setShowLoginModal(false)}
        />
      </>
    );
  }

  // Get first letter of display name for avatar
  const name = displayName || user?.email?.split('@')[0] || 'U';
  const avatarLetter = name.charAt(0).toUpperCase();

  return (
    <div className={cn('relative', className)}>
      <RichTooltip content={name} size="compact">
        <button
          data-testid="user-avatar"
          aria-label={t('common.userMenu', { name, defaultValue: `User menu for ${name}` })}
          aria-haspopup="menu"
          aria-expanded={showDropdown}
          onClick={() => setShowDropdown(!showDropdown)}
          className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-cyan-500 text-white font-bold flex items-center justify-center hover:shadow-lg hover:shadow-purple-500/30 transition-all duration-300 cursor-pointer border-2 border-purple-300 dark:border-purple-600"
        >
          {avatarLetter}
        </button>
      </RichTooltip>

      {/* Dropdown Menu */}
      {showDropdown && (
        <div className="absolute right-0 mt-2 w-56 rounded-lg border border-purple-500/30 bg-panel shadow-lg z-50">
          <div className="px-4 py-3 border-b border-purple-500/20">
            <p className="text-sm font-semibold text-text-primary">{name}</p>
            <p className="text-xs text-text-secondary">{user?.email}</p>
          </div>
          {quota && (
            <button
              onClick={handleCreditsClick}
              aria-disabled={pricing.disabled || undefined}
              className={cn(
                'w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-highlight-hover transition-colors cursor-pointer',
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
          )}
          <button
            onClick={() => {
              setShowDropdown(false);
              signOut();
            }}
            className="w-full px-4 py-2 text-left text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 dark:hover:bg-red-500/20 transition-colors flex items-center gap-2 border-t border-purple-500/20"
          >
            <LogOut className="w-4 h-4" />
            {isHydrated ? t('common.logout') : ''}
          </button>
        </div>
      )}

      {/* Close dropdown when clicking outside */}
      {showDropdown && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setShowDropdown(false)}
        />
      )}
    </div>
  );
};

export default ProfileButton;
