/**
 * Admin Beta Users API
 *
 * GET /api/admin/beta-users?status=pending&q=search
 *
 * List users with their beta access status. Supports filtering by
 * account_status and searching by email/display_name.
 * Admin only.
 *
 * Query parameters:
 *   - status: 'pending' | 'approved' | 'all' (default: 'all')
 *   - q: string (optional, min 2 chars) - Search query
 *   - page: number (default: 1)
 *   - limit: number (default: 20, max: 50)
 */

import { NextRequest } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { paginatedResponse, parsePagination, errors } from '@/lib/api';
import { escapeLikePattern } from '@/lib/utils';

interface BetaUser {
  id: string;
  email: string;
  display_name: string | null;
  account_status: string;
  role: string;
  created_at: string;
}

export async function GET(request: NextRequest) {
  const context = 'api/admin/beta-users.GET';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get('status') || 'all';
    const query = searchParams.get('q')?.trim().toLowerCase();
    const pagination = parsePagination(searchParams, { defaultLimit: 20, maxLimit: 50 });

    const supabase = getAdminClient();

    // Build count query
    let countQuery = supabase
      .from('user_profiles')
      .select('id', { count: 'exact', head: true });

    // Apply status filter
    if (statusFilter === 'pending' || statusFilter === 'approved') {
      countQuery = countQuery.eq('account_status', statusFilter);
    }

    // Apply search filter
    if (query && query.length >= 2) {
      const safeQuery = escapeLikePattern(query);
      countQuery = countQuery.or(`email.ilike.%${safeQuery}%,display_name.ilike.%${safeQuery}%`);
    }

    const { count: totalCount, error: countError } = await countQuery;

    if (countError) {
      throw new Error(`Failed to count users: ${countError.message}`);
    }

    // Build data query
    let dataQuery = supabase
      .from('user_profiles')
      .select('id, email, display_name, account_status, role, created_at');

    if (statusFilter === 'pending' || statusFilter === 'approved') {
      dataQuery = dataQuery.eq('account_status', statusFilter);
    }

    if (query && query.length >= 2) {
      const safeQuery = escapeLikePattern(query);
      dataQuery = dataQuery.or(`email.ilike.%${safeQuery}%,display_name.ilike.%${safeQuery}%`);
    }

    const { data: users, error } = await dataQuery
      .order('created_at', { ascending: false })
      .range(pagination.offset, pagination.offset + pagination.limit - 1) as {
      data: BetaUser[] | null;
      error: Error | null;
    };

    if (error) {
      throw new Error(`Failed to fetch users: ${error.message}`);
    }

    logger.debug('Beta users listed', {
      context,
      metadata: { statusFilter, query, page: pagination.page, resultCount: users?.length || 0, total: totalCount || 0 },
    });

    return paginatedResponse(users || [], pagination, totalCount || 0);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to list beta users', { context, error: errorMessage });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}
