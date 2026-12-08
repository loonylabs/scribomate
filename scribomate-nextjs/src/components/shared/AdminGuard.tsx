'use client';

/**
 * AdminGuard - Role-based access control wrapper for admin pages
 *
 * Wraps admin pages to ensure only users with 'admin' role can access them.
 * Shows loading state while checking auth, and access denied message for non-admins.
 *
 * Usage:
 *   export default function AdminPage() {
 *     return (
 *       <AdminGuard>
 *         <YourAdminContent />
 *       </AdminGuard>
 *     );
 *   }
 */

import React, { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Shield, ArrowLeft, Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { Button } from '@/components/design-system';
import { useUserRole } from '@/lib/hooks/useUserRole';

interface AdminGuardProps {
  children: ReactNode;
  /** Redirect to this path if not admin (default: show access denied) */
  redirectTo?: string;
  /** Allow moderators to access (default: false, admin only) */
  allowModerator?: boolean;
}

export function AdminGuard({
  children,
  redirectTo,
  allowModerator = false,
}: AdminGuardProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const { isAdmin, isModerator, isLoading, isAuthenticated } = useUserRole();

  // Show loading while checking auth state
  if (isLoading) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="mt-4 text-text-secondary">
            {t('common.loading', 'Loading...')}
          </p>
        </div>
      </ScreenLayout>
    );
  }

  // Check if user has required role
  const hasAccess = isAdmin || (allowModerator && isModerator);

  // If not authenticated, redirect to login
  if (!isAuthenticated) {
    if (redirectTo) {
      router.replace(redirectTo);
      return null;
    }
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

  // If authenticated but no access, show access denied
  if (!hasAccess) {
    if (redirectTo) {
      router.replace(redirectTo);
      return null;
    }
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] px-6">
          <div className="bg-panel rounded-2xl p-8 max-w-md w-full text-center border border-border shadow-lg">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-500/10 flex items-center justify-center">
              <Shield className="w-8 h-8 text-red-500" />
            </div>
            <h1 className="text-2xl font-bold text-text-primary mb-2">
              {t('admin.accessDenied', 'Access Denied')}
            </h1>
            <p className="text-text-secondary mb-6">
              {t(
                'admin.accessDeniedDesc',
                'You do not have permission to access this page. Admin privileges are required.'
              )}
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

  // User has access, render children
  return <>{children}</>;
}

export default AdminGuard;
