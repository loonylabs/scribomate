'use client';

/**
 * useUserRole - Hook for role-based access control
 *
 * Provides convenient helpers for checking user roles.
 * Role is fetched from AuthContext (user_profiles.role)
 *
 * Usage:
 *   const { role, isAdmin, isModerator, isLoading } = useUserRole();
 *   if (!isAdmin) return <AccessDenied />;
 */

import { useAuth, UserRole } from '@/lib/contexts/AuthContext';

export interface UseUserRoleResult {
  /** Current user role: 'user' | 'moderator' | 'admin' */
  role: UserRole;

  /** True if user has admin role */
  isAdmin: boolean;

  /** True if user has moderator role */
  isModerator: boolean;

  /** True if user has admin OR moderator role */
  isPrivileged: boolean;

  /** True while auth state is loading */
  isLoading: boolean;

  /** True if user is authenticated */
  isAuthenticated: boolean;
}

/**
 * Hook for role-based access control
 *
 * @example
 * // In a protected admin page:
 * const { isAdmin, isLoading } = useUserRole();
 *
 * if (isLoading) return <Loading />;
 * if (!isAdmin) return <AccessDenied />;
 *
 * return <AdminContent />;
 */
export function useUserRole(): UseUserRoleResult {
  const { role, isLoading, isAuthenticated } = useAuth();

  return {
    role,
    isAdmin: role === 'admin',
    isModerator: role === 'moderator',
    isPrivileged: role === 'admin' || role === 'moderator',
    isLoading,
    isAuthenticated,
  };
}

export default useUserRole;

// Re-export UserRole type for convenience
export type { UserRole };
