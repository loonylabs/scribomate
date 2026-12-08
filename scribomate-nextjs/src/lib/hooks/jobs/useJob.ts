/**
 * useJob Hook (R42 / lj03)
 *
 * Generic Realtime-aware status hook for any of the three job tables
 * (sys_jobs_llm, sys_jobs_pipeline, sys_jobs_export).
 *
 * Subscribe-First Pattern (avoids race-condition where the job completes
 * between INSERT and Subscribe):
 *   1. supabase.channel(...).subscribe(cb)
 *   2. cb('SUBSCRIBED') → REST GET /api/jobs/<table>/<id>/status (initial fetch)
 *   3. realtime UPDATE events → setState
 *   4. visibilitychange listener → re-fetch when tab becomes visible again
 *      (mobile users / background tabs)
 *
 * Auto-cleanup:
 *   - Unsubscribes channel + removes visibilitychange listener on unmount
 *   - Auto-unsubscribes when reaching terminal status (completed | failed)
 *
 * Replaces `useExportJobStatus` (deleted) and the polling pattern previously
 * used by `useBookPipeline` (now Realtime). `useAgentProgress` (legacy
 * polling) is still used by the non-LLM Export Studio + Timeline sub-pipelines
 * which run on `sys_jobs_export` and are out of R42 scope.
 */

'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { onPostgresChanges } from '@/lib/realtime/subscribeToTableUpdates';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import { jobRowSchema, type JobRow, type JobStatus } from '@/lib/api/schemas/jobs.schema';

export type JobTable = 'sys_jobs_llm' | 'sys_jobs_pipeline' | 'sys_jobs_export';

const TABLE_TO_STATUS_PATH: Record<JobTable, string> = {
  sys_jobs_llm: '/api/jobs/llm',
  sys_jobs_pipeline: '/api/jobs/pipeline',
  // Story 10 cleanup will replace useExportJobStatus → /api/jobs/export
  sys_jobs_export: '/api/jobs/export',
};

export interface UseJobOptions {
  /** Show a toast on terminal status (success or failure) */
  toastOnComplete?: boolean;
  /** Custom success toast message — defaults to t('jobs.toasts.completed') */
  successMessage?: string;
  /** Custom error toast message — defaults to error_message or t('jobs.toasts.failed') */
  errorMessage?: string;
}

export interface UseJobReturn<TResult = unknown> {
  /** Current job status (null while initial state is unknown) */
  status: JobStatus | null;
  /** Result data (only present when status='completed') */
  data: TResult | null;
  /** Error message (only present when status='failed') */
  error: string | null;
  /** True while initial fetch is in flight or job is still pending/running */
  isLoading: boolean;
  /** True when status is 'completed' or 'failed' */
  isTerminal: boolean;
  /** Force a re-fetch (e.g., for explicit refresh button) */
  refetch: () => Promise<void>;
}

export type { JobStatus };

export function useJob<TResult = unknown>(
  jobId: string | null,
  table: JobTable,
  options: UseJobOptions = {}
): UseJobReturn<TResult> {
  const { t } = useTranslation();
  const toast = useToast();

  const [status, setStatus] = useState<JobStatus | null>(null);
  const [data, setData] = useState<TResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const channelRef = useRef<RealtimeChannel | null>(null);
  // Tracks whether toast has already fired for the current jobId — prevents
  // duplicate toasts when both initial-fetch and realtime-event return the
  // same terminal status.
  const toastFiredRef = useRef<string | null>(null);

  // Keep callbacks stable across renders by routing latest values through a
  // ref. Without this, `options = {}` (new object every render) churns the
  // useCallback identity, which in turn re-runs the subscribe useEffect on
  // every parent render — causing duplicate subscriptions and lost fetch
  // results in tests.
  const optionsRef = useRef(options);
  const tRef = useRef(t);
  const toastRef = useRef(toast);
  optionsRef.current = options;
  tRef.current = t;
  toastRef.current = toast;

  const applyRow = useCallback((row: JobRow) => {
    const opts = optionsRef.current;
    setStatus(row.status);
    setData((row.result_data as TResult | undefined) ?? null);
    setError(row.error_message ?? null);
    setIsLoading(row.status === 'pending' || row.status === 'running');

    const isTerminal = row.status === 'completed' || row.status === 'failed';
    if (isTerminal && opts.toastOnComplete && toastFiredRef.current !== row.id) {
      toastFiredRef.current = row.id;
      if (row.status === 'completed') {
        toastRef.current.success(opts.successMessage ?? tRef.current('jobs.toasts.completed'));
      } else {
        toastRef.current.error(
          opts.errorMessage ?? row.error_message ?? tRef.current('jobs.toasts.failed')
        );
      }
    }

    // Auto-unsubscribe on terminal status — no further updates expected
    if (isTerminal && channelRef.current) {
      void channelRef.current.unsubscribe();
      channelRef.current = null;
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    if (!jobId) return;
    try {
      const res = await fetch(`${TABLE_TO_STATUS_PATH[table]}/${jobId}/status`);
      if (!res.ok) {
        if (res.status === 404) {
          // Job not found (or RLS-hidden) — surface as failure
          setError(tRef.current('jobs.error.networkError'));
          setStatus('failed');
          setIsLoading(false);
        } else {
          logger.warn('useJob fetch returned non-ok', {
            context: 'useJob',
            metadata: { jobId, table, httpStatus: res.status },
          });
        }
        return;
      }
      const json = (await res.json()) as { success: boolean; data: unknown };
      const parsed = jobRowSchema.safeParse(json.data);
      if (!parsed.success) {
        logger.warn('useJob fetch — invalid row payload', {
          context: 'useJob',
          metadata: { jobId, table, errors: parsed.error.issues },
        });
        return;
      }
      applyRow(parsed.data);
    } catch (err) {
      logger.error('useJob fetch failed', {
        context: 'useJob',
        metadata: { jobId, table },
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, [jobId, table, applyRow]);

  // Subscribe + Initial Fetch
  useEffect(() => {
    if (!jobId) {
      setStatus(null);
      setData(null);
      setError(null);
      setIsLoading(false);
      toastFiredRef.current = null;
      return;
    }

    // Reset toast-fired tracker for new jobId
    toastFiredRef.current = null;

    const supabase = createClient();
    const baseChannel = supabase.channel(`job_${table}_${jobId}`);
    const channel = onPostgresChanges(
      baseChannel,
      { event: 'UPDATE', schema: 'public', table, filter: `id=eq.${jobId}` },
      (payload) => {
        const parsed = jobRowSchema.safeParse(payload.new);
        if (!parsed.success) {
          logger.warn('useJob realtime — invalid payload', {
            context: 'useJob',
            metadata: { jobId, table, errors: parsed.error.issues },
          });
          return;
        }
        applyRow(parsed.data);
      },
    ).subscribe((subscribeStatus: string) => {
        if (subscribeStatus === 'SUBSCRIBED') {
          // Initial fetch happens AFTER subscribe is active — closes the
          // race-condition window where job could complete between INSERT
          // and our subscription
          void fetchStatus();
        }
      });

    channelRef.current = channel;
    setIsLoading(true);

    return () => {
      if (channelRef.current) {
        void channelRef.current.unsubscribe();
        channelRef.current = null;
      }
    };
  }, [jobId, table, applyRow, fetchStatus]);

  // Visibility-Change Reconnect: when user returns to tab, refetch the
  // current state in case Realtime missed an update during background.
  useEffect(() => {
    if (!jobId) return;

    const handler = () => {
      if (
        document.visibilityState === 'visible' &&
        status &&
        status !== 'completed' &&
        status !== 'failed'
      ) {
        void fetchStatus();
      }
    };
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, [jobId, status, fetchStatus]);

  return {
    status,
    data,
    error,
    isLoading,
    isTerminal: status === 'completed' || status === 'failed',
    refetch: fetchStatus,
  };
}
