/**
 * usePipelineJob — Generic Realtime hook for backend-orchestrated pipelines
 *
 * Subscribes to:
 *   - parent `sys_jobs_pipeline` row (top-level status, current_phase,
 *     sub_phase, progress_percent, input_config)
 *   - all `sys_jobs_llm` children with `pipeline_id = <parent>` (granular
 *     per-step status — concept-child, section-child, conversation-round, …)
 *
 * Children are the source of truth for per-step progress. The supplied
 * `mapper` is a pure function that combines parent-row + children +
 * input_config into a kind-specific ViewModel — UI components render from
 * that ViewModel without ever talking to the DB.
 *
 * Replaces the legacy service-layer polling loops (storySpark.service.ts)
 * and the hardcoded-null fields in useBookPipeline. One Realtime pattern
 * for every backend-orchestrated pipeline.
 *
 * Subscribe-First (race-protected): subscribe → after SUBSCRIBED → initial
 * fetch via `/api/jobs/pipeline/<id>/status?include_children=true`. If the
 * pipeline already terminated between INSERT and our subscribe, the initial
 * fetch resolves the state correctly.
 */

'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { onPostgresChanges } from '@/lib/realtime/subscribeToTableUpdates';
import { logger } from '@/lib/logging';
import type { JobStatus } from '@/lib/api/schemas/jobs.schema';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================
// Types
// ============================================

export interface PipelineRow {
  id: string;
  status: JobStatus;
  kind: string;
  book_id?: string | null;
  current_phase?: string | null;
  sub_phase?: string | null;
  progress_percent?: number | null;
  input_config?: Record<string, unknown> | null;
  result_summary?: unknown;
  error_message?: string | null;
  credits_reserved?: number | null;
  credits_actual?: number | null;
  created_at?: string;
  started_at?: string | null;
  completed_at?: string | null;
}

export interface PipelineChildRow {
  id: string;
  use_case: string;
  status: JobStatus;
  model?: string | null;
  credits_reserved?: number | null;
  credits_actual?: number | null;
  error_message?: string | null;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
}

/**
 * Export-job children — sys_jobs_export rows with `pipeline_id = <parent>`.
 * Used by pipelines that spawn TTI image-export children
 * (e.g. illustrated-book-lite). For pipelines that only spawn LLM children
 * (Story Spark etc.) this is always an empty array.
 *
 * Status uses the legacy upper-case casing of sys_jobs_export
 * ('PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR') — kept verbatim so
 * mappers can branch without re-mapping.
 */
export interface PipelineExportChildRow {
  id: string;
  export_type: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR' | string;
  metadata?: unknown;
  file_url?: string | null;
  credits_deducted?: number | null;
  cost_dollars?: number | null;
  error_message?: string | null;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
}

/**
 * Pure function that turns the realtime state into a kind-specific UI
 * ViewModel. `pipeline` is null while the initial fetch is in flight.
 */
export type PipelineMapper<TViewModel> = (input: {
  pipeline: PipelineRow | null;
  children: PipelineChildRow[];
  exportChildren: PipelineExportChildRow[];
}) => TViewModel;

export interface UsePipelineJobOptions<TViewModel> {
  /** The current pipelineId — null when no pipeline is active. */
  pipelineId: string | null;
  /** Pure mapper: (parent + children) → ViewModel. */
  mapper: PipelineMapper<TViewModel>;
}

export interface UsePipelineJobReturn<TViewModel> {
  /** Pipeline UUID being tracked (null when none). */
  pipelineId: string | null;
  /** Top-level pipeline status from sys_jobs_pipeline. */
  status: JobStatus | null;
  /** Mapper output. Recomputed whenever pipeline-row or children change. */
  view: TViewModel;
  /** Raw pipeline-row (escape hatch for cases the mapper doesn't cover). */
  pipeline: PipelineRow | null;
  /** Raw children list, sorted by created_at ascending. */
  children: PipelineChildRow[];
  /** Raw export-job children (TTI etc.), sorted by created_at ascending. */
  exportChildren: PipelineExportChildRow[];
  /** True while initial fetch is in flight. */
  isLoading: boolean;
  /** True when status is 'completed'. */
  isCompleted: boolean;
  /** True when status is 'failed'. */
  isFailed: boolean;
  /** error_message from sys_jobs_pipeline (when failed). */
  error: string | null;
  /** Force re-fetch — used by visibilitychange listener internally. */
  refetch: () => Promise<void>;
}

// ============================================
// Hook
// ============================================

export function usePipelineJob<TViewModel>(
  options: UsePipelineJobOptions<TViewModel>,
): UsePipelineJobReturn<TViewModel> {
  const { pipelineId, mapper } = options;

  const [pipeline, setPipeline] = useState<PipelineRow | null>(null);
  const [children, setChildren] = useState<PipelineChildRow[]>([]);
  const [exportChildren, setExportChildren] = useState<PipelineExportChildRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Keep mapper stable across renders. Components that pass an inline mapper
  // would otherwise churn the useMemo identity below — but the mapper is
  // expected to be a pure function defined in module scope, so this is just
  // belt-and-braces.
  const mapperRef = useRef(mapper);
  mapperRef.current = mapper;

  const parentChannelRef = useRef<RealtimeChannel | null>(null);
  const childrenChannelRef = useRef<RealtimeChannel | null>(null);
  const exportChildrenChannelRef = useRef<RealtimeChannel | null>(null);

  // -----------------------------------------
  // Initial fetch (used post-SUBSCRIBED + on visibility change)
  // -----------------------------------------
  const fetchStatus = useCallback(async () => {
    if (!pipelineId) return;
    try {
      const res = await apiFetch(`/api/jobs/pipeline/${pipelineId}/status?include_children=true`,
      );
      if (!res.ok) {
        if (res.status !== 404) {
          logger.warn('usePipelineJob — fetch returned non-ok', {
            context: 'usePipelineJob',
            metadata: { pipelineId, httpStatus: res.status },
          });
        }
        return;
      }
      const json = (await res.json()) as {
        success: boolean;
        data: PipelineRow & {
          children?: PipelineChildRow[];
          exportChildren?: PipelineExportChildRow[];
        };
      };
      const data = json.data;
      const fetchedChildren = data.children ?? [];
      const fetchedExportChildren = data.exportChildren ?? [];
      // Strip child arrays off the parent record so the row shape stays clean
      const {
        children: _children,
        exportChildren: _exportChildren,
        ...pipelineRow
      } = data as PipelineRow & {
        children?: PipelineChildRow[];
        exportChildren?: PipelineExportChildRow[];
      };
      void _children;
      void _exportChildren;
      setPipeline(pipelineRow);
      setChildren(
        [...fetchedChildren].sort((a, b) =>
          a.created_at.localeCompare(b.created_at),
        ),
      );
      setExportChildren(
        [...fetchedExportChildren].sort((a, b) =>
          a.created_at.localeCompare(b.created_at),
        ),
      );
    } catch (err) {
      logger.error('usePipelineJob — fetch failed', {
        context: 'usePipelineJob',
        metadata: { pipelineId },
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, [pipelineId]);

  // -----------------------------------------
  // Subscribe to parent pipeline-row UPDATEs
  // -----------------------------------------
  useEffect(() => {
    if (!pipelineId) {
      setPipeline(null);
      setChildren([]);
      setExportChildren([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const supabase = createClient();
    const baseChannel = supabase.channel(`pipeline_parent_${pipelineId}`);
    const channel = onPostgresChanges<PipelineRow>(
      baseChannel,
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'sys_jobs_pipeline',
        filter: `id=eq.${pipelineId}`,
      },
      (payload) => {
        setPipeline(payload.new ?? null);
      },
    ).subscribe(async (subStatus) => {
        if (subStatus === 'SUBSCRIBED') {
          await fetchStatus();
          setIsLoading(false);
        } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT') {
          logger.warn('usePipelineJob — parent channel error', {
            context: 'usePipelineJob',
            metadata: { pipelineId, subStatus },
          });
          setIsLoading(false);
        }
      });

    parentChannelRef.current = channel;
    return () => {
      void channel.unsubscribe();
      parentChannelRef.current = null;
    };
  }, [pipelineId, fetchStatus]);

  // -----------------------------------------
  // Subscribe to children INSERT/UPDATE events
  // -----------------------------------------
  useEffect(() => {
    if (!pipelineId) return;

    const supabase = createClient();
    const baseChannel = supabase.channel(`pipeline_children_${pipelineId}`);
    const channel = onPostgresChanges<PipelineChildRow>(
      baseChannel,
      {
        event: '*',
        schema: 'public',
        table: 'sys_jobs_llm',
        filter: `pipeline_id=eq.${pipelineId}`,
      },
      (payload) => {
        const row = payload.new;
        if (!row?.id) return;
        setChildren((prev) => upsertChild(prev, row));
      },
    ).subscribe();

    childrenChannelRef.current = channel;
    return () => {
      void channel.unsubscribe();
      childrenChannelRef.current = null;
    };
  }, [pipelineId]);

  // -----------------------------------------
  // Subscribe to export-children INSERT/UPDATE events (TTI etc.)
  // -----------------------------------------
  useEffect(() => {
    if (!pipelineId) return;

    const supabase = createClient();
    const baseChannel = supabase.channel(`pipeline_export_children_${pipelineId}`);
    const channel = onPostgresChanges<PipelineExportChildRow>(
      baseChannel,
      {
        event: '*',
        schema: 'public',
        table: 'sys_jobs_export',
        filter: `pipeline_id=eq.${pipelineId}`,
      },
      (payload) => {
        const row = payload.new;
        if (!row?.id) return;
        setExportChildren((prev) => upsertExportChild(prev, row));
      },
    ).subscribe();

    exportChildrenChannelRef.current = channel;
    return () => {
      void channel.unsubscribe();
      exportChildrenChannelRef.current = null;
    };
  }, [pipelineId]);

  // -----------------------------------------
  // Visibility-change reconnect
  // -----------------------------------------
  useEffect(() => {
    if (!pipelineId) return;
    const handler = () => {
      if (
        document.visibilityState === 'visible' &&
        pipeline?.status &&
        pipeline.status !== 'completed' &&
        pipeline.status !== 'failed'
      ) {
        void fetchStatus();
      }
    };
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, [pipelineId, pipeline?.status, fetchStatus]);

  // -----------------------------------------
  // Compute view model
  // -----------------------------------------
  const view = useMemo(
    () => mapperRef.current({ pipeline, children, exportChildren }),
    [pipeline, children, exportChildren],
  );

  return {
    pipelineId,
    status: pipeline?.status ?? null,
    view,
    pipeline,
    children,
    exportChildren,
    isLoading,
    isCompleted: pipeline?.status === 'completed',
    isFailed: pipeline?.status === 'failed',
    error: pipeline?.error_message ?? null,
    refetch: fetchStatus,
  };
}

// ============================================
// Helpers
// ============================================

function upsertChild(
  prev: PipelineChildRow[],
  next: PipelineChildRow,
): PipelineChildRow[] {
  const idx = prev.findIndex((p) => p.id === next.id);
  if (idx === -1) {
    return [...prev, next].sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    );
  }
  const updated = [...prev];
  updated[idx] = { ...updated[idx], ...next };
  return updated;
}

function upsertExportChild(
  prev: PipelineExportChildRow[],
  next: PipelineExportChildRow,
): PipelineExportChildRow[] {
  const idx = prev.findIndex((p) => p.id === next.id);
  if (idx === -1) {
    return [...prev, next].sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    );
  }
  const updated = [...prev];
  updated[idx] = { ...updated[idx], ...next };
  return updated;
}
