/**
 * GET /api/users/quota
 * Returns the authenticated user's current quota with tier config
 *
 * Response:
 * {
 *   quota: {
 *     tier: string;
 *     displayName: string;
 *     periodStart: string;
 *     periodEnd: string;
 *     credits: { total, remaining, used, percentage };
 *     llm: { budget, spent, remaining }; // Legacy, always 0
 *     tts: { limit, used, remaining };   // Legacy, always 0
 *     allowedProviders: string[];
 *   }
 * }
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

interface QuotaRpcResult {
  tier: string;
  display_name: string;
  period_start_date: string;
  period_end_date: string;
  credits_total: number;
  credits_remaining: number;
  credits_used: number;
  allowed_providers: string[];
}

export async function GET() {
  try {
    // Authenticate user via Supabase (cookie-based)
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      logger.warn('[users/quota] Missing user authentication', {
        context: 'GET /api/users/quota',
        metadata: { hasUserId: false }
      });
      return errors.unauthorized();
    }

    const userId = user.id;

    // Use admin client for quota operations (bypasses RLS)
    const adminClient = getAdminClient();

    // Call the database function to get current quota with tier config
    const { data, error } = await adminClient.rpc(
      'get_current_quota', { p_user_id: userId }
    );

    if (error) {
      logger.error('[users/quota] Failed to fetch user quota', {
        context: 'GET /api/users/quota',
        error: error.message,
        metadata: { userId }
      });
      return errors.internal('Failed to fetch quota');
    }

    // The function returns an array with one row, extract it
    const quotaData = Array.isArray(data) && data.length > 0
      ? data[0] as QuotaRpcResult
      : null;

    if (!quotaData) {
      logger.warn('[users/quota] No active quota found for user', {
        context: 'GET /api/users/quota',
        metadata: { userId }
      });
      return errors.notFound('Active quota');
    }

    // Format the response with unified credits (matches Express backend)
    const quota = {
      tier: quotaData.tier,
      displayName: quotaData.display_name,
      periodStart: quotaData.period_start_date,
      periodEnd: quotaData.period_end_date,

      // Unified credits (primary)
      credits: {
        total: quotaData.credits_total || 0,
        remaining: quotaData.credits_remaining || 0,
        used: quotaData.credits_used || 0,
        percentage: quotaData.credits_total > 0
          ? Math.round((quotaData.credits_remaining / quotaData.credits_total) * 100)
          : 0
      },

      // Legacy fields (deprecated, for backward compatibility)
      llm: {
        budget: 0,
        spent: 0,
        remaining: 0
      },
      tts: {
        limit: 0,
        used: 0,
        remaining: 0
      },

      allowedProviders: quotaData.allowed_providers
    };

    logger.debug('[users/quota] Quota fetched successfully', {
      context: 'GET /api/users/quota',
      metadata: {
        userId,
        tier: quota.tier,
        creditsRemaining: quota.credits.remaining
      }
    });

    return NextResponse.json({ quota });
  } catch (error) {
    logger.error('[users/quota] Internal error', {
      context: 'GET /api/users/quota',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return errors.internal();
  }
}
