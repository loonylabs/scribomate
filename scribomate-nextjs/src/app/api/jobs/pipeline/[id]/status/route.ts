/**
 * GET /api/jobs/pipeline/[id]/status (R42 / lj02)
 *
 * Returns the current status of a pipeline job. Optionally includes child
 * LLM jobs when `?include_children=true` is passed (used by the Story Spark
 * UI to render the per-section progress).
 *
 * RLS-protected: users only see their own pipelines (and their own children).
 */

import { NextRequest } from 'next/server';
import { requireAuthWithClient } from '@/lib/api';
import { errors, handleAPIError, successResponse } from '@/lib/api/responses';
import { logger } from '@/lib/logging';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PIPELINE_COLUMNS = [
  'id',
  'user_id',
  'book_id',
  'kind',
  'status',
  'current_phase',
  'sub_phase',
  'progress_percent',
  'input_config',
  'result_summary',
  'error_message',
  'warnings',
  'credits_reserved',
  'credits_actual',
  'created_at',
  'started_at',
  'completed_at',
  'updated_at',
].join(', ');

const CHILD_COLUMNS = [
  'id',
  'use_case',
  'status',
  'model',
  'credits_reserved',
  'credits_actual',
  'error_message',
  'created_at',
  'started_at',
  'completed_at',
].join(', ');

const EXPORT_CHILD_COLUMNS = [
  'id',
  'export_type',
  'status',
  'metadata',
  'file_url',
  'credits_deducted',
  'cost_dollars',
  'error_message',
  'created_at',
  'started_at',
  'completed_at',
].join(', ');

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, supabase } = await requireAuthWithClient();
    const { id } = await params;

    if (!UUID_REGEX.test(id)) {
      return errors.validation('Invalid pipeline ID');
    }

    const includeChildren =
      request.nextUrl.searchParams.get('include_children') === 'true';

    const { data: pipeline, error } = await supabase
      .from('sys_jobs_pipeline')
      .select(PIPELINE_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      logger.error('Failed to fetch pipeline status', {
        context: 'jobs/pipeline/status',
        metadata: { userId: user.id, pipelineId: id },
        error: error.message,
      });
      return errors.internal('Failed to fetch pipeline');
    }

    if (!pipeline) {
      return errors.notFound('Pipeline');
    }

    if (!includeChildren) {
      return successResponse(pipeline);
    }

    const [{ data: children, error: childError }, { data: exportChildren, error: exportChildError }] = await Promise.all([
      supabase
        .from('sys_jobs_llm')
        .select(CHILD_COLUMNS)
        .eq('pipeline_id', id)
        .order('created_at', { ascending: true }),
      supabase
        .from('sys_jobs_export')
        .select(EXPORT_CHILD_COLUMNS)
        .eq('pipeline_id', id)
        .order('created_at', { ascending: true }),
    ]);

    // pipeline is typed as a generic record because of the dynamic SELECT string
    const pipelineRecord = pipeline as unknown as Record<string, unknown>;

    if (childError) {
      logger.warn('Failed to fetch pipeline children — returning pipeline alone', {
        context: 'jobs/pipeline/status',
        metadata: { userId: user.id, pipelineId: id },
        error: childError.message,
      });
      return successResponse({
        ...pipelineRecord,
        children: [],
        exportChildren: exportChildError ? [] : (exportChildren ?? []),
      });
    }

    if (exportChildError) {
      logger.warn('Failed to fetch pipeline export children — returning pipeline + LLM children only', {
        context: 'jobs/pipeline/status',
        metadata: { userId: user.id, pipelineId: id },
        error: exportChildError.message,
      });
    }

    return successResponse({
      ...pipelineRecord,
      children: children ?? [],
      exportChildren: exportChildError ? [] : (exportChildren ?? []),
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'jobs/pipeline/status',
      apiPath: 'GET /api/jobs/pipeline/[id]/status',
    });
  }
}
