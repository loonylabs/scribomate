/**
 * requireAdmin - Server-side admin role check for API routes
 *
 * Verifies that the authenticated user has admin role.
 * Returns null if check passes, or a NextResponse error if unauthorized.
 *
 * Usage in API routes:
 *   const error = await requireAdmin();
 *   if (error) return error;
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';

export type UserRole = 'user' | 'moderator' | 'admin';

interface RequireAdminOptions {
  /** Allow moderators in addition to admins (default: false) */
  allowModerator?: boolean;
}

/**
 * Check if the current user has admin (or optionally moderator) role.
 *
 * @returns null if authorized, NextResponse error if not
 *
 * @example
 * // In an API route:
 * export async function POST(request: Request) {
 *   const authError = await requireAdmin();
 *   if (authError) return authError;
 *
 *   // ... rest of handler
 * }
 */
export async function requireAdmin(
  options: RequireAdminOptions = {}
): Promise<NextResponse | null> {
  const { allowModerator = false } = options;

  try {
    // Get authenticated user
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      logger.warn('[requireAdmin] No authenticated user', {
        context: 'requireAdmin',
      });
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    // Use admin client to get role (bypasses RLS)
    const adminClient = getAdminClient();
    const { data, error } = await adminClient
      .from('user_profiles')
      .select('role')
      .eq('id', user.id)
      .single() as { data: { role: UserRole } | null; error: any };

    if (error) {
      logger.error('[requireAdmin] Failed to fetch user role', {
        context: 'requireAdmin',
        error: error.message,
        metadata: { userId: user.id },
      });
      return NextResponse.json(
        { error: 'Failed to verify permissions' },
        { status: 500 }
      );
    }

    const role = (data?.role as UserRole) || 'user';
    const isAdmin = role === 'admin';
    const isModerator = role === 'moderator';
    const hasAccess = isAdmin || (allowModerator && isModerator);

    if (!hasAccess) {
      logger.warn('[requireAdmin] Insufficient permissions', {
        context: 'requireAdmin',
        metadata: { userId: user.id, role, requiredRole: 'admin' },
      });
      return NextResponse.json(
        { error: 'Admin privileges required' },
        { status: 403 }
      );
    }

    // User is authorized
    logger.debug('[requireAdmin] Access granted', {
      context: 'requireAdmin',
      metadata: { userId: user.id, role },
    });

    return null;
  } catch (error) {
    logger.error('[requireAdmin] Internal error', {
      context: 'requireAdmin',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * Get the current user's role without returning an error.
 * Useful when you want to check the role but handle the response yourself.
 *
 * @returns { userId, role } or null if not authenticated
 */
export async function getUserRole(): Promise<{
  userId: string;
  role: UserRole;
} | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return null;

    const adminClient = getAdminClient();
    const { data } = await adminClient
      .from('user_profiles')
      .select('role')
      .eq('id', user.id)
      .single() as { data: { role: UserRole } | null };

    return {
      userId: user.id,
      role: (data?.role as UserRole) || 'user',
    };
  } catch {
    return null;
  }
}
