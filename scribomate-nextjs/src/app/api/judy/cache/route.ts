/**
 * Judy Cache API
 *
 * GET /api/judy/cache?userId=...&ruleId=...
 *   Returns a single cache entry (or all entries if no ruleId)
 *
 * POST /api/judy/cache
 *   Increments the call count for a user/rule combination
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import type { JudyRuleCache } from '@/lib/judy';

// Type for Supabase response
interface SupabaseResponse<T> {
  data: T | null;
  error: { message: string; code?: string } | null;
}

// GET: Fetch cache entry/entries
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const ruleId = searchParams.get('ruleId');

    // Validate that userId matches authenticated user (security)
    if (userId && userId !== user.id) {
      return errors.forbidden('Unauthorized access to other user data');
    }

    const targetUserId = userId || user.id;

    // EGRESS OPTIMIZATION: Select only needed columns
    // Note: Table has last_triggered_at, not last_called_at or created_at
    const JUDY_CACHE_COLUMNS = 'user_id, rule_id, call_count, last_triggered_at';

    if (ruleId) {
      // Fetch single cache entry
      // Note: Table may not be in generated types yet, using type assertion
      const result = await supabase
        .from('user_judy_rules_cache' as 'user_profiles')
        .select(JUDY_CACHE_COLUMNS)
        .eq('user_id', targetUserId)
        .eq('rule_id' as 'id', ruleId)
        .single();

      const { data, error } = result as unknown as SupabaseResponse<JudyRuleCache>;

      if (error) {
        if (error.code === 'PGRST116') {
          // Not found - return null (not an error)
          return NextResponse.json(null);
        }
        logger.error('[judy/cache] Failed to fetch cache entry', {
          context: 'GET /api/judy/cache',
          error: error.message,
          metadata: { userId: targetUserId, ruleId },
        });
        return errors.internal('Failed to fetch cache entry');
      }

      return NextResponse.json(data);
    } else {
      // Fetch all cache entries for user
      const result = await supabase
        .from('user_judy_rules_cache' as 'user_profiles')
        .select(JUDY_CACHE_COLUMNS)
        .eq('user_id', targetUserId);

      const { data, error } = result as unknown as SupabaseResponse<JudyRuleCache[]>;

      if (error) {
        logger.error('[judy/cache] Failed to fetch cache entries', {
          context: 'GET /api/judy/cache',
          error: error.message,
          metadata: { userId: targetUserId },
        });
        return errors.internal('Failed to fetch cache entries');
      }

      return NextResponse.json(data || []);
    }
  } catch (error) {
    logger.error('[judy/cache] Internal error', {
      context: 'GET /api/judy/cache',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}

// POST: Increment cache entry
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const { userId, ruleId } = body;

    if (!ruleId) {
      return errors.validation('Missing ruleId');
    }

    // Validate that userId matches authenticated user (security)
    if (userId && userId !== user.id) {
      return errors.forbidden('Unauthorized access to other user data');
    }

    const targetUserId = userId || user.id;

    // increment_judy_cache is SECURITY DEFINER with no EXECUTE grant for browser
    // roles (privilege lockdown 2026-10-15), so it must run as service role.
    // Ownership: targetUserId is the session user here — a foreign userId was
    // rejected with 403 above — and the function body takes p_user_id on trust.
    const serviceClient = createJobServiceClient();
    const result = await (serviceClient.rpc as Function).call(serviceClient, 'increment_judy_cache', {
      p_user_id: targetUserId,
      p_rule_id: ruleId,
    });

    const { error } = result as SupabaseResponse<void>;

    if (error) {
      logger.error('[judy/cache] Failed to increment cache', {
        context: 'POST /api/judy/cache',
        error: error.message,
        metadata: { userId: targetUserId, ruleId },
      });
      return errors.internal('Failed to increment cache');
    }

    logger.debug('[judy/cache] Cache incremented', {
      context: 'POST /api/judy/cache',
      metadata: { userId: targetUserId, ruleId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('[judy/cache] Internal error', {
      context: 'POST /api/judy/cache',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
