/**
 * useProtectedNavigation - Hook for navigating to protected routes
 *
 * Instead of redirecting to /login page, this hook opens the global login dialog
 * when an unauthenticated user tries to access a protected route.
 *
 * After successful login, the user is redirected to /dashboard (not the original destination).
 *
 * Usage:
 * ```tsx
 * const { navigateProtected } = useProtectedNavigation();
 *
 * // In click handler:
 * onClick={() => navigateProtected('/settings')}
 * ```
 */

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { logger } from '@/lib/logging';
import { useAuth } from '@/lib/contexts/AuthContext';

export function useProtectedNavigation() {
  const { isAuthenticated, isLoading, openLoginDialog } = useAuth();
  const router = useRouter();

  /**
   * Navigate to a protected route.
   * If authenticated: navigates directly to the route.
   * If not authenticated: opens the login dialog (redirects to /dashboard after login).
   */
  const navigateProtected = useCallback(
    (href: string) => {
      // Don't do anything while auth is loading
      if (isLoading) {
        logger.debug('Auth loading, waiting', { context: 'useProtectedNavigation' });
        return;
      }

      if (isAuthenticated) {
        // User is authenticated, navigate directly
        logger.debug('Authenticated, navigating', { context: 'useProtectedNavigation', metadata: { href } });
        router.push(href);
      } else {
        // User is not authenticated, open login dialog
        logger.debug('Not authenticated, opening login dialog', { context: 'useProtectedNavigation' });
        openLoginDialog();
      }
    },
    [isAuthenticated, isLoading, openLoginDialog, router]
  );

  return {
    navigateProtected,
    isAuthenticated,
    isLoading,
  };
}
