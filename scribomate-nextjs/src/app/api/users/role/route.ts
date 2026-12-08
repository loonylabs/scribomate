/**
 * GET /api/users/role
 * Returns the authenticated user's role for access control
 *
 * Response:
 * {
 *   role: 'user' | 'moderator' | 'admin'
 * }
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

export type UserRole = 'user' | 'moderator' | 'admin';

export interface UserRoleResponse {
  role: UserRole;
}

export async function GET() {
  try {
    // Authenticate user via Supabase (cookie-based)
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      logger.warn('[users/role] Missing user authentication', {
        context: 'GET /api/users/role',
        metadata: { hasUserId: false }
      });
      return errors.unauthorized();
    }

    const userId = user.id;

    // Use admin client to bypass RLS and get the role
    const adminClient = getAdminClient();

    const { data, error } = await adminClient
      .from('user_profiles')
      .select('role')
      .eq('id', userId)
      .single() as { data: { role: UserRole } | null; error: any };

    if (error) {
      logger.error('[users/role] Failed to fetch user role', {
        context: 'GET /api/users/role',
        error: error.message,
        metadata: { userId }
      });
      return errors.internal('Failed to fetch role');
    }

    // Default to 'user' if no role found (shouldn't happen due to DB default)
    const role: UserRole = (data?.role as UserRole) || 'user';

    logger.debug('[users/role] Role fetched successfully', {
      context: 'GET /api/users/role',
      metadata: { userId, role }
    });

    return NextResponse.json({ role } as UserRoleResponse);
  } catch (error) {
    logger.error('[users/role] Internal error', {
      context: 'GET /api/users/role',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return errors.internal();
  }
}
