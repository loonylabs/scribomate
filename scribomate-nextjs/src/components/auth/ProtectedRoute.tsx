'use client';

/**
 * ProtectedRoute - Client-side route protection wrapper
 *
 * Opens login dialog for unauthenticated users instead of redirecting to /login page.
 * After successful login, user is redirected to /dashboard (not the protected route).
 *
 * Use this to wrap protected page content.
 */

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/contexts/AuthContext';
import { logger } from '@/lib/logging';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, isLoading, openLoginDialog, loginDialogOpen } = useAuth();
  const router = useRouter();

  // Track if we've already triggered the dialog for this access attempt
  const hasTriggeredDialogRef = useRef(false);

  useEffect(() => {
    // Wait for auth to load
    if (isLoading) return;

    // Open login dialog if not authenticated (only once per access attempt)
    if (!user && !hasTriggeredDialogRef.current && !loginDialogOpen) {
      logger.debug('User not authenticated, opening login dialog', { context: 'ProtectedRoute' });
      hasTriggeredDialogRef.current = true;
      openLoginDialog();
    }

    // Reset the flag when user logs in
    if (user) {
      hasTriggeredDialogRef.current = false;
    }
  }, [user, isLoading, openLoginDialog, loginDialogOpen]);

  // Redirect to home if dialog is closed without login
  useEffect(() => {
    // If dialog was triggered, then closed, and user is still not logged in
    if (hasTriggeredDialogRef.current && !loginDialogOpen && !user && !isLoading) {
      logger.debug('Login dialog closed without login, redirecting to home', { context: 'ProtectedRoute' });
      hasTriggeredDialogRef.current = false;
      router.replace('/');
    }
  }, [loginDialogOpen, user, isLoading, router]);

  // Show loading while checking auth
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-2 border-border border-t-accent-violet rounded-full animate-spin" />
      </div>
    );
  }

  // Show loading state while dialog is open (content shouldn't be visible)
  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-2 border-border border-t-accent-violet rounded-full animate-spin" />
      </div>
    );
  }

  return <>{children}</>;
}
