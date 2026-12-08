/**
 * GET /api/jobs/llm/[id]/status (R42 / lj02)
 *
 * Returns the current status of an LLM job. Frontend uses this for:
 * 1. Initial fetch before subscribing to Realtime (avoids race when job
 *    completes between INSERT and Subscribe)
 * 2. Reconnect refetch when the tab regains focus (`visibilitychange`)
 *
 * RLS-protected: users only see their own jobs.
 */

import { NextRequest } from 'next/server';
import { requireAuthWithClient } from '@/lib/api';
import { errors, handleAPIError, successResponse } from '@/lib/api/responses';
import { logger } from '@/lib/logging';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SELECT_COLUMNS = [
  'id',
  'user_id',
  'book_id',
  'pipeline_id',
  'use_case',
  'status',
  'model',
  'provider',
  'input_tokens',
  'output_tokens',
  'reasoning_tokens',
  'cache_read_tokens',
  'cost_dollars',
  'credits_reserved',
  'credits_actual',
  'result_data',
  'error_message',
  'module',
  'action',
  'created_at',
  'started_at',
  'completed_at',
  'updated_at',
].join(', ');

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, supabase } = await requireAuthWithClient();
    const { id } = await params;

    if (!UUID_REGEX.test(id)) {
      return errors.validation('Invalid job ID');
    }

    const { data: job, error } = await supabase
      .from('sys_jobs_llm')
      .select(SELECT_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      logger.error('Failed to fetch LLM job status', {
        context: 'jobs/llm/status',
        metadata: { userId: user.id, jobId: id },
        error: error.message,
      });
      return errors.internal('Failed to fetch job');
    }

    // RLS hides jobs of other users → maybeSingle returns null with no error
    if (!job) {
      return errors.notFound('Job');
    }

    return successResponse(job);
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'jobs/llm/status',
      apiPath: 'GET /api/jobs/llm/[id]/status',
    });
  }
}
