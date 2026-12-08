'use client';

/**
 * Login Page
 *
 * Standalone login page for route protection redirects.
 * Supports returnUrl parameter for post-login redirect.
 *
 * Flow:
 * 1. User tries to access protected route → Middleware redirects here
 * 2. returnUrl is preserved in query params
 * 3. User logs in → AuthContext redirects to returnUrl
 */

import React, { Suspense, useState, useEffect, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TosCheckbox } from '@/components/shared/TosCheckbox';
import { PasswordLoginForm } from '@/components/auth/PasswordLoginForm';
import { NoLoginMethodsNotice } from '@/components/auth/NoLoginMethodsNotice';
import { isFeatureEnabled } from '@/lib/config/featureFlags';
import { complianceService } from '@/lib/services/compliance.service';
import { useAuth } from '@/lib/contexts/AuthContext';
import { ScreenLayout } from '@/components/layout';
import { logger } from '@/lib/logging';

function LoginContent() {
  const { t } = useTranslation();
  const { user, signInWithGoogle } = useAuth();
  // Build-time constants (NEXT_PUBLIC_*), so server and client render agree.
  const googleLogin = isFeatureEnabled('googleLogin');
  const noLoginMethod = !googleLogin && !isFeatureEnabled('passwordLogin');
  const router = useRouter();
  const searchParams = useSearchParams();

  const returnUrl = searchParams.get('returnUrl') || '/';

  const [tosAccepted, setTosAccepted] = useState(false);
  const [tosError, setTosError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Redirect to returnUrl if already logged in
  useEffect(() => {
    if (user) {
      router.push(returnUrl);
    }
  }, [user, returnUrl, router]);

  const handleTosChange = useCallback((checked: boolean) => {
    setTosAccepted(checked);
    setTosError(false);
  }, []);

  const handleTosMissing = useCallback(() => setTosError(true), []);

  const handleGoogleLogin = useCallback(async () => {
    if (!googleLogin) return;
    if (!tosAccepted) {
      setTosError(true);
      return;
    }

    setIsLoading(true);

    try {
      // Mark TOS as pending BEFORE OAuth redirect
      await complianceService.markTosPendingAcceptance();

      // Store returnUrl for post-OAuth redirect
      if (typeof window !== 'undefined' && returnUrl !== '/') {
        sessionStorage.setItem('auth_return_url', returnUrl);
      }

      // Initiate Google OAuth
      await signInWithGoogle();
    } catch (error) {
      logger.error('Login error', { context: 'LoginPage', error: String(error) });
      setIsLoading(false);
    }
  }, [googleLogin, tosAccepted, signInWithGoogle, returnUrl]);

  const handleBack = useCallback(() => {
    router.push('/');
  }, [router]);

  // Don't show login form if already authenticated
  if (user) {
    return (
      <ScreenLayout>
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="w-8 h-8 border-2 border-border border-t-accent-violet rounded-full animate-spin" />
        </div>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout>
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-4">
        {/* Login Card */}
        <div className="bg-panel rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-border">
          {/* Header */}
          <div className="flex flex-col items-center pt-8 px-6">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-500 to-cyan-500 flex items-center justify-center mb-4 shadow-lg">
              <BookOpen size={32} className="text-white" />
            </div>
            <h1 className="text-2xl font-bold text-text-primary mb-2">
              {t('auth.welcomeTitle', 'Welcome to Scribomate')}
            </h1>
            <p className="text-text-secondary text-center">
              {t(
                'auth.welcomeSubtitle',
                'Sign in to create AI-powered books'
              )}
            </p>
          </div>

          {/* TOS Section */}
          <div className="px-6 py-6">
            <div className="mb-6">
              <TosCheckbox
                checked={tosAccepted}
                onChange={handleTosChange}
                error={tosError}
              />
            </div>

            {/* Google Login Button — hidden when NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=false */}
            {googleLogin && (
            <button
              onClick={handleGoogleLogin}
              disabled={!tosAccepted || isLoading}
              className={`
                w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl
                font-medium text-base transition-all duration-200
                ${
                  tosAccepted && !isLoading
                    ? 'bg-surface border-2 border-border text-text-secondary hover:bg-highlight hover:border-border hover:shadow-md cursor-pointer'
                    : 'bg-highlight border-2 border-border text-text-muted cursor-not-allowed'
                }
              `}
            >
              {isLoading ? (
                <>
                  <div className="w-5 h-5 border-2 border-gray-300 border-t-purple-500 rounded-full animate-spin" />
                  <span>{t('common.loading', 'Loading...')}</span>
                </>
              ) : (
                <>
                  {/* Google Icon */}
                  <svg width="20" height="20" viewBox="0 0 24 24">
                    <path
                      fill={tosAccepted ? '#4285F4' : '#9CA3AF'}
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill={tosAccepted ? '#34A853' : '#9CA3AF'}
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill={tosAccepted ? '#FBBC05' : '#9CA3AF'}
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill={tosAccepted ? '#EA4335' : '#9CA3AF'}
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>
                    {t('auth.continueWithGoogle', 'Continue with Google')}
                  </span>
                </>
              )}
            </button>
            )}

            {/* Helper text */}
            {!noLoginMethod && !tosAccepted && (
              <p className="mt-3 text-xs text-center text-text-muted">
                {t(
                  'auth.tosRequiredHint',
                  'Please accept the Terms of Service and Privacy Policy to continue'
                )}
              </p>
            )}

            {/* Email + password — renders nothing unless the passwordLogin flag is on */}
            <PasswordLoginForm
              tosAccepted={tosAccepted}
              onTosMissing={handleTosMissing}
              returnTo={returnUrl}
            />
            {noLoginMethod && <NoLoginMethodsNotice />}
          </div>

          {/* Footer */}
          {googleLogin && (
            <div className="px-6 pb-6">
              <p className="text-xs text-center text-text-muted">
                {t(
                  'auth.autoAccountCreation',
                  "Signing in with Google creates an account automatically if you don't have one yet."
                )}
              </p>
            </div>
          )}
        </div>
      </div>
    </ScreenLayout>
  );
}

function LoginFallback() {
  return (
    <ScreenLayout>
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-2 border-border border-t-accent-violet rounded-full animate-spin" />
      </div>
    </ScreenLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginContent />
    </Suspense>
  );
}
