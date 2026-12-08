'use client';

// Initialize i18n globally - must be imported before any component uses translations
import '@/lib/i18n/config';

/**
 * AppProviders - full provider chain for the (app) route group.
 *
 * Authenticated app routes (book-creator, whiteboard, settings, dashboard, etc.)
 * need the complete context tree: theme, auth (with advanced sync hooks for
 * OAuth-token persistence and GDrive-token health probe), user profile, quota,
 * model selection, book storage, dialogs, and more.
 *
 * AuthProvider is included WITH enableAdvancedSync to mount the
 * useOAuthTokenSync + useGDriveTokenHealth effects.
 *
 * Provider nesting order (outside to inside):
 *
 * Layer 1 - Theme & UI:
 * 1. ThemeProvider, 2. ToastProvider, 3. ConsentProvider
 *
 * Layer 2 - Authentication & User:
 * 4. AuthProvider (advanced), 5. UserProfileProvider
 *
 * Layer 3 - Feature Contexts:
 * 6. QuotaProvider, 7. ModelSelectionProvider, 8. TTSSelectionProvider,
 * 9. ScribomateBookStorageProvider, 10. SeriesProvider,
 * 11. WhiteboardSessionProvider, 12. JudyProvider
 *
 * Layer 4 - UI Utilities:
 * 13. ConfirmDialogProvider, 14. DeletePreviewProvider,
 * 15. EasyModeProvider, 16. AutoSaveProvider
 */

import React, { ReactNode } from 'react';
import { ToastContainer } from '@/components/shared/ToastContainer';
import { BeaconOverlay } from '@/components/Judy';
import { GlobalLoginModal } from '@/components/auth/GlobalLoginModal';
import { GoogleDriveReconnectBanner } from '@/components/auth/GoogleDriveReconnectBanner';
import { GDriveReconnectModal } from '@/components/auth/GDriveReconnectModal';
import { OfflineBanner } from '@/components/pwa/OfflineBanner';
import { AppUpdateBanner } from '@/components/pwa/AppUpdateBanner';
import { ForceUpdateModal } from '@/components/pwa/ForceUpdateModal';
import { TermsConsentGate } from '@/components/shared/TermsConsentGate';
import { useReadManifestAutoSync } from '@/lib/hooks/pwa/useReadManifestAutoSync';
import { isFeatureEnabled } from '@/lib/config/featureFlags';
import {
  ThemeProvider,
  AuthProvider,
  ModelSelectionProvider,
  ToastProvider,
  ScribomateBookStorageProvider,
  QuotaProvider,
  ConfirmDialogProvider,
  DeletePreviewProvider,
  RegenerationPreviewProvider,
  ConsentProvider,
  EasyModeProvider,
  AutoSaveProvider,
  UserProfileProvider,
  WhiteboardSessionProvider,
  JudyProvider,
  TTSSelectionProvider,
  SeriesProvider,
  ForceUpdateProvider,
} from '@/lib/contexts';

interface AppProvidersProps {
  children: ReactNode;
}

/**
 * Side-effect-only mount component for the read-manifest auto-sync hook.
 * Must live inside the AuthProvider tree because the hook reads
 * isAuthenticated from useAuth().
 */
function ReadManifestAutoSyncMount() {
  useReadManifestAutoSync();
  return null;
}

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ForceUpdateProvider>
        <ConsentProvider>
          <AuthProvider enableAdvancedSync>
            <ForceUpdateModal />
            {/* After ForceUpdateModal on purpose: an outdated client must be
                updated before it is asked to agree to anything. */}
            <TermsConsentGate />
            <GDriveReconnectModal />
            <AppUpdateBanner />
            <OfflineBanner />
            <GoogleDriveReconnectBanner />
            <ReadManifestAutoSyncMount />
            <UserProfileProvider>
              <QuotaProvider>
                <ModelSelectionProvider>
                  <TTSSelectionProvider>
                    <ScribomateBookStorageProvider>
                    <SeriesProvider>
                    <WhiteboardSessionProvider>
                      <JudyProvider>
                        <ConfirmDialogProvider>
                          <DeletePreviewProvider>
                          <RegenerationPreviewProvider>
                          <EasyModeProvider>
                            <AutoSaveProvider>
                              {children}
                              <ToastContainer />
                              {isFeatureEnabled('judyEnabled') && <BeaconOverlay />}
                              <GlobalLoginModal />
                            </AutoSaveProvider>
                          </EasyModeProvider>
                          </RegenerationPreviewProvider>
                          </DeletePreviewProvider>
                        </ConfirmDialogProvider>
                      </JudyProvider>
                    </WhiteboardSessionProvider>
                  </SeriesProvider>
                  </ScribomateBookStorageProvider>
                  </TTSSelectionProvider>
                </ModelSelectionProvider>
              </QuotaProvider>
            </UserProfileProvider>
          </AuthProvider>
        </ConsentProvider>
        </ForceUpdateProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
