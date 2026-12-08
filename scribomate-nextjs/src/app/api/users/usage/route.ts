/**
 * GET /api/users/usage
 *
 * Returns the authenticated user's usage history with filtering, pagination, and statistics
 *
 * Query parameters:
 *   - limit: number (default: 50, max: 500)
 *   - offset: number (default: 0)
 *   - dateFrom: ISO 8601 string (optional)
 *   - dateTo: ISO 8601 string (optional)
 *   - operationType: string (optional)
 *   - modelFamily: string (optional)
 *   - sortBy: 'date' | 'operation_type' | 'endpoint' | 'model_family' | 'credits_deducted' (default: 'date')
 *   - sortOrder: 'asc' | 'desc' (default: 'desc')
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

interface UsageLog {
  id: string;
  created_at: string;
  operation_type: string;
  endpoint: string;
  model_name: string;
  model_family: string;
  model_tier: string | null;
  provider: string;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number | null;
  cache_read_tokens: number | null;
  credits_deducted: number;
  success: boolean;
  error_message: string | null;
  module: string | null;
  action: string | null;
  actor: string | null;
}

interface UsageStats {
  total_operations: number;
  total_credits_deducted: number;
  total_input_tokens: number;
  total_output_tokens: number;
  breakdown_by_operation: Record<string, number>;
  breakdown_by_model_family: Record<string, number>;
}

function calculateStats(logs: UsageLog[]): UsageStats {
  const stats: UsageStats = {
    total_operations: logs.length,
    total_credits_deducted: 0,
    total_input_tokens: 0,
    total_output_tokens: 0,
    breakdown_by_operation: {},
    breakdown_by_model_family: {},
  };

  logs.forEach((log) => {
    stats.total_credits_deducted += log.credits_deducted || 0;
    stats.total_input_tokens += log.input_tokens || 0;
    stats.total_output_tokens += log.output_tokens || 0;

    // Breakdown by operation type
    if (log.operation_type) {
      stats.breakdown_by_operation[log.operation_type] =
        (stats.breakdown_by_operation[log.operation_type] || 0) + 1;
    }

    // Breakdown by model family
    if (log.model_family) {
      stats.breakdown_by_model_family[log.model_family] =
        (stats.breakdown_by_model_family[log.model_family] || 0) + 1;
    }
  });

  return stats;
}

export async function GET(request: NextRequest) {
  const context = 'GET /api/users/usage';

  try {
    // Authenticate user via Supabase (cookie-based)
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      logger.warn('[users/usage] Missing user authentication', {
        context,
        metadata: { hasUserId: false },
      });
      return errors.unauthorized();
    }

    const userId = user.id;

    // Parse query parameters
    const searchParams = request.nextUrl.searchParams;
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '50'), 1), 500);
    const offset = Math.max(parseInt(searchParams.get('offset') || '0'), 0);
    const dateFrom = searchParams.get('dateFrom') || searchParams.get('date_from');
    const dateTo = searchParams.get('dateTo') || searchParams.get('date_to');
    const operationType = searchParams.get('operationType') || searchParams.get('operation_type');
    const modelFamily = searchParams.get('modelFamily') || searchParams.get('model_family');
    const sortBy = searchParams.get('sortBy') || searchParams.get('sort_by') || 'date';
    const sortOrder = (searchParams.get('sortOrder') || searchParams.get('sort_order') || 'desc') as
      | 'asc'
      | 'desc';

    // Validate date range if provided
    if (dateFrom && isNaN(new Date(dateFrom).getTime())) {
      return errors.validation('Invalid dateFrom format');
    }
    if (dateTo && isNaN(new Date(dateTo).getTime())) {
      return errors.validation('Invalid dateTo format');
    }

    logger.debug('[users/usage] Fetching usage history', {
      context,
      metadata: {
        userId,
        limit,
        offset,
        dateFrom,
        dateTo,
        operationType,
        modelFamily,
        sortBy,
        sortOrder,
      },
    });

    // Use admin client for database access (bypasses RLS)
    const adminClient = getAdminClient();

    // Map sortBy to actual column names
    const sortColumn = sortBy === 'date' ? 'created_at' : sortBy;

    // Build base query using the enriched view (includes model_family from cfg_models)
    let filteredQuery = adminClient
      .from('bill_usage_view')
      .select(
        'id, created_at, operation_type, endpoint, model_name, model_family, model_tier, provider, input_tokens, output_tokens, reasoning_tokens, cache_read_tokens, credits_deducted, success, error_message, module, action, actor',
        { count: 'exact' }
      )
      .eq('user_id', userId)
      .order(sortColumn, { ascending: sortOrder === 'asc' })
      .range(offset, offset + limit - 1);

    // Apply filters
    if (dateFrom) {
      filteredQuery = filteredQuery.gte('created_at', dateFrom);
    }
    if (dateTo) {
      filteredQuery = filteredQuery.lte('created_at', dateTo);
    }
    if (operationType) {
      filteredQuery = filteredQuery.eq('operation_type', operationType);
    }
    if (modelFamily) {
      filteredQuery = filteredQuery.eq('model_family', modelFamily);
    }

    // Fetch filtered usage logs
    const { data: filteredLogs, error: filteredError, count: totalCount } = await filteredQuery;

    if (filteredError) {
      logger.error('[users/usage] Failed to fetch filtered usage logs', {
        context,
        metadata: { userId, error: filteredError.message },
      });
      return errors.internal('Failed to fetch usage history');
    }

    // Fetch all-time stats for comparison (also from enriched view)
    const { data: allTimeLogs, error: allTimeError } = await adminClient
      .from('bill_usage_view')
      .select('credits_deducted, input_tokens, output_tokens, operation_type, model_family')
      .eq('user_id', userId);

    if (allTimeError) {
      logger.error('[users/usage] Failed to fetch all-time usage stats', {
        context,
        metadata: { userId, error: allTimeError.message },
      });
      return errors.internal('Failed to calculate statistics');
    }

    // Calculate statistics
    const filteredStats = calculateStats((filteredLogs as UsageLog[]) || []);
    const allTimeStats = calculateStats((allTimeLogs as UsageLog[]) || []);

    // Build response matching Express backend format
    const response = {
      data: {
        usage_logs: ((filteredLogs as UsageLog[]) || []).map((log) => ({
          id: log.id,
          timestamp: log.created_at, // API response uses 'timestamp' for backwards compatibility
          operation_type: log.operation_type,
          endpoint: log.endpoint,
          model_name: log.model_name,
          model_family: log.model_family,
          model_tier: log.model_tier,
          provider: log.provider,
          input_tokens: log.input_tokens,
          output_tokens: log.output_tokens,
          reasoning_tokens: log.reasoning_tokens,
          cache_read_tokens: log.cache_read_tokens,
          credits_deducted: log.credits_deducted,
          success: log.success,
          error_message: log.error_message,
          module: log.module,
          action: log.action,
          actor: log.actor,
        })),
        pagination: {
          total_count: totalCount || 0,
          limit,
          offset,
          has_more: (totalCount || 0) > offset + limit,
        },
        stats: {
          filtered_period: filteredStats,
          all_time: allTimeStats,
        },
      },
    };

    logger.info('[users/usage] Usage history fetched', {
      context,
      metadata: {
        userId,
        recordsReturned: filteredLogs?.length || 0,
        totalCount,
        filteredCredits: filteredStats.total_credits_deducted,
        allTimeCredits: allTimeStats.total_credits_deducted,
      },
    });

    return NextResponse.json(response);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[users/usage] Request failed', {
      context,
      metadata: { error: errorMessage },
    });
    return errors.internal(errorMessage);
  }
}
