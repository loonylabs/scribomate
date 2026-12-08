'use client';

// Initialize i18n globally - must be imported before any component uses translations
import '@/lib/i18n/config';

/**
 * MarketingProviders - lightweight provider chain for the (marketing) route group.
 *
 * Anonymous landing-page visitors do not need the app's heavy contexts
 * (Quota, ScribomateBookStorage, Whiteboard, Judy, etc.).
 * Only contexts required for theming, toasts, consent banner, and the
 * login modal are mounted here.
 *
 * AuthProvider is included WITHOUT enableAdvancedSync — the OAuth-token-sync
 * and GDrive-health-probe hooks are skipped to keep anonymous visits free
 * of useless backend calls.
 */

import React, { ReactNode } from 'react';
import { ToastContainer } from '@/components/shared/ToastContainer';
import { GlobalLoginModal } from '@/components/auth/GlobalLoginModal';
import { OfflineBanner } from '@/components/pwa/OfflineBanner';
import {
  ThemeProvider,
  ToastProvider,
  ConsentProvider,
  AuthProvider,
} from '@/lib/contexts';

interface MarketingProvidersProps {
  children: ReactNode;
}

export function MarketingProviders({ children }: MarketingProvidersProps) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ConsentProvider>
          <AuthProvider>
            <OfflineBanner />
            {children}
            <ToastContainer />
            <GlobalLoginModal />
          </AuthProvider>
        </ConsentProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
