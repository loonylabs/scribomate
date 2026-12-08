/**
 * Admin User Search API
 *
 * GET /api/admin/users/search?q=searchterm
 *
 * Search for users by email or display name (paginated).
 * Returns users that are NOT already partners by default.
 * Admin only.
 *
 * Query parameters:
 *   - q: string (required, min 2 chars) - Search query
 *   - includePartners: boolean (default: false) - Include users who are already partners
 *   - page: number (default: 1) - Page number (1-indexed)
 *   - limit: number (default: 20, max: 50) - Items per page
 *   - offset: number - Alternative to page-based pagination
 */

import { NextRequest } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { paginatedResponse, parsePagination, successResponse, errors } from '@/lib/api';
import { escapeLikePattern } from '@/lib/utils';

interface UserSearchResult {
  id: string;
  email: string;
  display_name: string | null;
  created_at: string;
  is_partner: boolean;
}

/**
 * Search users by email or display name
 * Excludes users who are already partners by default
 */
export async function GET(request: NextRequest) {
  const context = 'api/admin/users/search.GET';

  try {
    // Require admin role
    const authError = await requireAdmin();
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q')?.trim().toLowerCase();
    const includePartners = searchParams.get('includePartners') === 'true';

    // Parse pagination with admin-specific limits
    const pagination = parsePagination(searchParams, { defaultLimit: 20, maxLimit: 50 });

    if (!query || query.length < 2) {
      // Return empty paginated response for invalid queries
      return paginatedResponse<UserSearchResult>([], pagination, 0);
    }

    // Security: Escape LIKE pattern characters to prevent pattern injection (F-001)
    const safeQuery = escapeLikePattern(query);

    const supabase = getAdminClient();

    // Get existing partner user_ids first (needed for filtering and marking)
    const { data: partners } = (await supabase
      .from('bill_partner_accounts')
      .select('user_id')) as { data: { user_id: string }[] | null };

    const partnerUserIds = partners?.map((p) => p.user_id) || [];
    const partnerUserIdSet = new Set(partnerUserIds);

    // Build base query - apply partner filter at DB level for correct pagination
    let countQuery = supabase
      .from('user_profiles')
      .select('id', { count: 'exact', head: true })
      .or(`email.ilike.%${safeQuery}%,display_name.ilike.%${safeQuery}%`);

    // Exclude partners from count if not including them
    if (!includePartners && partnerUserIds.length > 0) {
      countQuery = countQuery.not('id', 'in', `(${partnerUserIds.join(',')})`);
    }

    const { count: totalCount, error: countError } = await countQuery;

    if (countError) {
      throw new Error(`Failed to count users: ${countError.message}`);
    }

    // Fetch paginated users with same filter applied
    let dataQuery = supabase
      .from('user_profiles')
      .select('id, email, display_name, created_at')
      .or(`email.ilike.%${safeQuery}%,display_name.ilike.%${safeQuery}%`);

    // Exclude partners from data if not including them
    if (!includePartners && partnerUserIds.length > 0) {
      dataQuery = dataQuery.not('id', 'in', `(${partnerUserIds.join(',')})`);
    }

    const { data: users, error } = (await dataQuery
      .order('email')
      .range(pagination.offset, pagination.offset + pagination.limit - 1)) as {
      data: { id: string; email: string; display_name: string | null; created_at: string }[] | null;
      error: Error | null;
    };

    if (error) {
      throw new Error(`Failed to search users: ${error.message}`);
    }

    // Mark users who are already partners (only relevant when includePartners=true)
    const results: UserSearchResult[] = (users || []).map((user) => ({
      ...user,
      is_partner: partnerUserIdSet.has(user.id),
    }));

    logger.debug('User search completed', {
      context,
      metadata: { query, page: pagination.page, resultCount: results.length, total: totalCount || 0 },
    });

    return paginatedResponse(results, pagination, totalCount || 0);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to search users', {
      context,
      error: errorMessage,
    });
    // Security: Don't expose internal error details in production (F-002)
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}
