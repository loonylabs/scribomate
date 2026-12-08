'use client';

/**
 * LoginModal Component
 *
 * Modal dialog for user login with TOS acceptance.
 * Ensures § 305 BGB compliance by requiring TOS acceptance BEFORE OAuth.
 *
 * Flow:
 * 1. User clicks "Login" → Modal opens
 * 2. User must check TOS checkbox to enable Google button
 * 3. On checkbox check → markTosPendingAcceptance() stores pending state
 * 4. User clicks Google → OAuth redirect
 * 5. After callback → processPendingTosAcceptance() records in DB
 *
 * With the `passwordLogin` feature flag on (local / self-hosted setups), an
 * email + password form below the Google button follows the same consent
 * order, gated by the same checkbox.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TosCheckbox } from './TosCheckbox';
import { PasswordLoginForm } from '@/components/auth/PasswordLoginForm';
import { NoLoginMethodsNotice } from '@/components/auth/NoLoginMethodsNotice';
import { isFeatureEnabled } from '@/lib/config/featureFlags';
import { complianceService } from '@/lib/services/compliance.service';
import { useAuth } from '@/lib/contexts/AuthContext';
import { logger } from '@/lib/logging';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const { signInWithGoogle } = useAuth();
  // Build-time constants (NEXT_PUBLIC_*), so server and client render agree.
  const googleLogin = isFeatureEnabled('googleLogin');
  const noLoginMethod = !googleLogin && !isFeatureEnabled('passwordLogin');
  const [tosAccepted, setTosAccepted] = useState(false);
  const [tosError, setTosError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Reset state when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      setTosAccepted(false);
      setTosError(false);
      setIsLoading(false);
    }
  }, [isOpen]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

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
      // This will be processed after OAuth callback in AuthContext
      await complianceService.markTosPendingAcceptance();
      logger.debug('TOS marked as pending, initiating Google OAuth', { context: 'LoginModal' });

      // Initiate Google OAuth
      await signInWithGoogle();
      // Note: This will redirect, so onClose won't be called
    } catch (error) {
      logger.error('Login error', { context: 'LoginModal', error: String(error) });
      setIsLoading(false);
    }
  }, [googleLogin, tosAccepted, signInWithGoogle]);

  // SSR safety check
  if (typeof document === 'undefined' || !isOpen) {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999] animate-in fade-in duration-200"
      onClick={onClose}
    >
      {/* Dialog Container */}
      <div
        className="relative bg-panel rounded-2xl shadow-2xl max-w-md w-full mx-4 overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 p-2 rounded-full text-text-muted hover:text-text-primary hover:bg-highlight transition-colors"
          aria-label={t('common.close')}
        >
          <X size={20} />
        </button>

        {/* Header with Icon */}
        <div className="flex flex-col items-center pt-8 px-6">
          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-500 to-cyan-500 flex items-center justify-center mb-4 shadow-lg">
            <BookOpen size={32} className="text-white" />
          </div>
          <h2
            id="login-modal-title"
            className="text-2xl font-bold text-text-primary mb-2"
          >
            {t('auth.welcomeTitle', 'Willkommen bei Scribomate')}
          </h2>
          <p className="text-text-secondary text-center">
            {t('auth.welcomeSubtitle', 'Melde dich an, um KI-gestützte Bücher zu erstellen')}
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
                <div className="w-5 h-5 border-2 border-border border-t-purple-500 rounded-full animate-spin" />
                <span>{t('common.loading', 'Laden...')}</span>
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
                <span>{t('auth.continueWithGoogle', 'Mit Google fortfahren')}</span>
              </>
            )}
          </button>
          )}

          {/* Helper text */}
          {!noLoginMethod && !tosAccepted && (
            <p className="mt-3 text-xs text-center text-text-muted">
              {t(
                'auth.tosRequiredHint',
                'Bitte akzeptiere die AGB und Datenschutzerklärung, um fortzufahren'
              )}
            </p>
          )}

          {/* Email + password — renders nothing unless the passwordLogin flag is on */}
          <PasswordLoginForm tosAccepted={tosAccepted} onTosMissing={handleTosMissing} />
          {noLoginMethod && <NoLoginMethodsNotice />}
        </div>

        {/* Footer */}
        {googleLogin && (
          <div className="px-6 pb-6">
            <p className="text-xs text-center text-text-muted">
              {t(
                'auth.autoAccountCreation',
                'Mit Google wird automatisch ein Konto erstellt, falls du noch keins hast.'
              )}
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default LoginModal;
