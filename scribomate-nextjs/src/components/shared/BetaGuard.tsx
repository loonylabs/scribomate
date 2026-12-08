'use client';

/**
 * BetaGuard - Access control wrapper for beta whitelist
 *
 * Wraps pages to ensure only approved beta users can access them.
 * Shows waitlist screen for pending users. Admins/moderators bypass.
 *
 * Usage:
 *   export default function ProtectedPage() {
 *     return (
 *       <BetaGuard>
 *         <YourContent />
 *       </BetaGuard>
 *     );
 *   }
 */

import React, { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Shield, ArrowLeft, Loader2, Clock } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { Button } from '@/components/design-system';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useUserRole } from '@/lib/hooks/useUserRole';

interface BetaGuardProps {
  children: ReactNode;
}

export function BetaGuard({ children }: BetaGuardProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const { accountStatus, isLoading: authLoading, isAuthenticated } = useAuth();
  const { isPrivileged, isLoading: roleLoading } = useUserRole();

  const isLoading = authLoading || roleLoading;

  // Show loading while checking auth state
  if (isLoading) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="mt-4 text-text-secondary" suppressHydrationWarning>
            {t('common.loading', 'Loading...')}
          </p>
        </div>
      </ScreenLayout>
    );
  }

  // Not authenticated — redirect to login
  if (!isAuthenticated) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] px-6">
          <div className="bg-panel rounded-2xl p-8 max-w-md w-full text-center border border-border shadow-lg">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-yellow-500/10 flex items-center justify-center">
              <Shield className="w-8 h-8 text-yellow-500" />
            </div>
            <h1 className="text-2xl font-bold text-text-primary mb-2">
              {t('auth.loginRequired', 'Login Required')}
            </h1>
            <p className="text-text-secondary mb-6">
              {t('auth.loginRequiredDesc', 'Please log in to access this page.')}
            </p>
            <Button
              variant="gradientPurple"
              size="lg"
              onClick={() => router.push('/')}
            >
              <ArrowLeft className="w-4 h-4" />
              {t('common.goHome', 'Go to Home')}
            </Button>
          </div>
        </div>
      </ScreenLayout>
    );
  }

  // Admins and moderators always have access
  if (isPrivileged) {
    return <>{children}</>;
  }

  // Approved users have access
  if (accountStatus === 'approved') {
    return <>{children}</>;
  }

  // Pending users see the waitlist screen
  return (
    <ScreenLayout>
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] px-6">
        <div className="bg-panel rounded-2xl p-8 max-w-md w-full text-center border border-border shadow-lg">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-purple-500/10 flex items-center justify-center">
            <Clock className="w-8 h-8 text-purple-500" />
          </div>
          <h1 className="text-2xl font-bold text-text-primary mb-2">
            {t('beta.waitlistTitle', 'Welcome to Scribomate!')}
          </h1>
          <p className="text-text-secondary mb-4">
            {t(
              'beta.waitlistDesc',
              'Your account is on the waitlist. We\'ll let you know when you\'re approved for beta access.'
            )}
          </p>
          <p className="text-text-muted text-sm mb-6">
            {t(
              'beta.waitlistHint',
              'We\'re onboarding beta testers in small batches to ensure the best experience.'
            )}
          </p>

          {/* Content discovery links */}
          <div className="flex flex-col gap-2 mb-6">
            <p className="text-xs text-text-muted mb-1">
              {t('beta.exploreContent', 'Explore our content while you wait:')}
            </p>
            <div className="flex gap-3 justify-center">
              <Button
                variant="nav"
                size="sm"
                onClick={() => router.push('/channels')}
              >
                {t('nav.channels', 'Channels')}
              </Button>
            </div>
          </div>

          <Button
            variant="gradientPurple"
            size="lg"
            onClick={() => router.push('/')}
          >
            <ArrowLeft className="w-4 h-4" />
            {t('common.goHome', 'Go to Home')}
          </Button>
        </div>
      </div>
    </ScreenLayout>
  );
}

export default BetaGuard;
