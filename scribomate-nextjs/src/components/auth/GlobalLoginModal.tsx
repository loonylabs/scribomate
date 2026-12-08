'use client';

/**
 * GlobalLoginModal - Global login dialog that redirects to dashboard on success
 *
 * This component listens to the AuthContext's loginDialogOpen state and shows
 * the LoginModal when triggered. After successful login, it redirects to /dashboard.
 *
 * It also handles the `?login=true&returnUrl=...` URL pattern (used by
 * external links — blog Trial-CTA, server-redirects from protected routes
 * — to land an anonymous visitor on `/` with the modal already open).
 * The detection runs from a `useEffect` reading `window.location` so it
 * does NOT require `useSearchParams()` (which would force the entire
 * tree into dynamic rendering and need a Suspense boundary).
 *
 * Used by:
 * - MarketingProviders + AppProviders (mounted globally)
 * - ProtectedRoute redirects to `/?login=true&returnUrl=...`
 * - Navigation links to protected routes (Settings, etc.)
 */

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/contexts/AuthContext';
import { LoginModal } from '@/components/shared/LoginModal';
import { logger } from '@/lib/logging';

export function GlobalLoginModal() {
  const { user, isLoading, loginDialogOpen, openLoginDialog, closeLoginDialog } = useAuth();
  const router = useRouter();

  // Track if dialog was open when login completed (to trigger redirect)
  const wasDialogOpenRef = useRef(false);

  // Open the dialog if landed with `?login=true` in the URL.
  // Read window.location directly (not useSearchParams) to avoid forcing
  // all parent routes into dynamic rendering.
  useEffect(() => {
    if (typeof window === 'undefined' || isLoading) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('login') === 'true' && !user) {
      const returnUrl = params.get('returnUrl') || undefined;
      openLoginDialog(returnUrl);
      // Clean the URL so refresh doesn't re-open the modal
      params.delete('login');
      params.delete('returnUrl');
      const cleanQuery = params.toString();
      const cleanUrl =
        window.location.pathname + (cleanQuery ? `?${cleanQuery}` : '');
      router.replace(cleanUrl, { scroll: false });
    }
    // Run once after auth resolves; the dialog is single-shot per landing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading]);

  // Track dialog open state
  useEffect(() => {
    if (loginDialogOpen) {
      wasDialogOpenRef.current = true;
    }
  }, [loginDialogOpen]);

  // Handle successful login - redirect to return URL or home
  useEffect(() => {
    // Only redirect if:
    // 1. User just logged in (user exists)
    // 2. Not in loading state
    // 3. Dialog was open (meaning login was triggered via this dialog)
    if (user && !isLoading && wasDialogOpenRef.current && loginDialogOpen) {
      // Check for stored return URL
      const returnUrl = typeof window !== 'undefined'
        ? sessionStorage.getItem('scribomate-login-return-url')
        : null;
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('scribomate-login-return-url');
      }

      logger.debug('Login successful, redirecting', { context: 'GlobalLoginModal', metadata: { returnUrl } });
      closeLoginDialog();
      wasDialogOpenRef.current = false;
      router.push(returnUrl || '/');
    }
  }, [user, isLoading, loginDialogOpen, closeLoginDialog, router]);

  // Close dialog and reset tracking when dialog closes
  const handleClose = () => {
    wasDialogOpenRef.current = false;
    closeLoginDialog();
  };

  return (
    <LoginModal
      isOpen={loginDialogOpen}
      onClose={handleClose}
    />
  );
}
