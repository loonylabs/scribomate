/**
 * useBookPipeline Hook (R42-Followup / Pattern B)
 *
 * Triggers and tracks the Whiteboard Auto-Pilot pipeline (init → story →
 * section-writing → done). Built on `usePipelineJob<T>` + the
 * `whiteboardAgentMapper`, so children are the source of truth for
 * per-step progress (conversation-rounds via `whiteboard-chat` children,
 * section-writing via `generate-whiteboard-story-section` children).
 *
 * Replaces the previous hand-rolled mapping that hardcoded
 * `subPhaseProgress: null` and `phaseResults: {}` — the legacy
 * `sys_jobs_export.metadata` granularity that was lost in R101-Delete is
 * now reconstructed from the realtime children list.
 *
 * Wrapper-hook API (kept symmetric with `useStorySparkPipeline`):
 *   - `start(bookId, opts)` — POST /initiate, store the new jobId
 *   - `resumeForBookId` option — look up a running pipeline on mount
 *   - `hasResolvedResume` — false until that lookup has settled
 *   - `progress`, `isRunning` — mapper-derived view model
 *
 * Convention for any future pipeline-kind wrapper: provide the same
 * three resume-related surfaces (`resumeForBookId` option,
 * `hasResolvedResume` boolean, `start` that updates the same id state).
 */

import { useState, useCallback, useEffect } from 'react';
import { usePipelineJob } from '@/lib/hooks/jobs/usePipelineJob';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import {
  whiteboardAgentMapper,
  type AgentProgressViewModel,
  type PipelineInputConfig,
} from '@/lib/services/agent/whiteboardAgentMapper';
import type {
  UseCaseOverride,
  AgentPhase,
  AgentPhaseResult,
} from '@/lib/services/agent/agent.types';
import type { QuotaInfo } from '@/lib/contexts/ToastContext';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Pipeline-Progress shape consumed by Whiteboard-Auto-Pilot UI.
 * Mirrors the pre-Pattern-B shape so existing components
 * (`PipelineProgressIndicator`, `WhiteboardSidepanelContent`) keep
 * working unchanged.
 */
export interface AgentProgressState {
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';
  currentPhase: AgentPhase;
  subPhase?: string | null;
  subPhaseProgress?: { current: number; total: number } | null;
  progressPercent: number;
  phaseResults: Partial<Record<string, AgentPhaseResult>>;
  warnings: string[];
  bookId?: string;
  startedAt?: string;
  videoUrl?: string;
  quotaInfo?: QuotaInfo;
  /** Original input_config from the pipeline row — used by retry handlers. */
  inputConfig?: PipelineInputConfig | null;
}

export interface BookPipelineOptions {
  concept: string;
  options?: {
    pipelineMode?: 'full' | 'dialog-only' | 'story-only' | 'sections-only';
    conversationRounds?: number;
    targetReadinessScore?: number;
    sectionCount?: number;
    sectionDensity?: 'nano' | 'micro' | 'minimal' | 'compact' | 'standard' | 'detailed' | 'rich';
    dialogDensity?: number;
    contentModel?: string;
    useCaseOverrides?: Record<string, UseCaseOverride>;
  };
}

function viewToLegacyState(view: AgentProgressViewModel): AgentProgressState {
  return {
    status: view.status,
    currentPhase: view.currentPhase,
    subPhase: view.subPhase,
    subPhaseProgress: view.subPhaseProgress,
    progressPercent: view.progressPercent,
    phaseResults: view.phaseResults,
    warnings: view.warnings,
    bookId: view.bookId,
    startedAt: view.startedAt,
    videoUrl: view.videoUrl,
    quotaInfo: view.quotaInfo,
    inputConfig: view.inputConfig,
  };
}

export interface UseBookPipelineOptions {
  /**
   * When set, look up the most recent pending/running Whiteboard
   * Auto-Pilot pipeline for this book on mount and re-attach to it.
   * Closes the gap where the user refreshes mid-pipeline and would
   * otherwise lose all visibility into a job that is still running on
   * the server (and risk double-starting it).
   */
  resumeForBookId?: string;
}

export function useBookPipeline(options: UseBookPipelineOptions = {}) {
  const { resumeForBookId } = options;
  const [jobId, setJobId] = useState<string | null>(null);
  const [hasResolvedResume, setHasResolvedResume] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const job = usePipelineJob({
    pipelineId: jobId,
    mapper: whiteboardAgentMapper,
  });

  // Resume on mount: pick up the most-recent open pipeline for this
  // book and attach to it.
  //
  // No `resumeAttemptedRef` — that was a React 18 Strict Mode trap. In
  // dev, Strict Mode runs every effect twice (mount → cleanup → mount).
  // A ref persists across that double-mount. So if the first mount
  // started a query and set the ref, the second mount would skip — but
  // the first cleanup also set `cancelled = true`, so the first query
  // result was discarded. Net effect: setJobId never called.
  //
  // Idempotency is sufficient via `|| jobId`: once we attach, the deps
  // change, the effect re-runs and the early-return blocks. With the
  // 5s timeout below, repeat queries (e.g. Strict Mode double-mount)
  // are cheap and safe — they'd both write the same jobId.
  useEffect(() => {
    // No book to resolve against → nothing to look up. Mark resolved
    // immediately so consumers can render their no-pipeline UI.
    if (!resumeForBookId) {
      setHasResolvedResume(true);
      return;
    }
    // Already attached (e.g., user just called start()) → also resolved.
    if (jobId) {
      setHasResolvedResume(true);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        // Adopt the latest job for this book (regardless of status), then
        // filter client-side. Three outcomes:
        //   1. Latest is pending/running → resume normally (mid-pipeline UI)
        //   2. Latest is failed AND created < 24h ago → resume so the user
        //      sees the error banner + retry button. Older failures are
        //      ignored (stale noise on every book-open otherwise).
        //   3. Latest is completed → ignore (book is done; the page renders
        //      the success state via the regular story-loaded path).
        const { data, error: lookupError } = await supabase
          .from('sys_jobs_pipeline')
          .select('id, status, current_phase, sub_phase, created_at')
          .eq('kind', 'whiteboard-full')
          .eq('book_id', resumeForBookId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (cancelled) return;
        if (lookupError) {
          logger.warn('[useBookPipeline] resume lookup failed', {
            context: 'useBookPipeline',
            metadata: { bookId: resumeForBookId, error: lookupError.message },
          });
          setHasResolvedResume(true);
          return;
        }
        if (data?.id) {
          const ageMs = Date.now() - new Date(data.created_at as string).getTime();
          const FAILED_RESUME_WINDOW_MS = 24 * 60 * 60 * 1000;
          const isOpen = data.status === 'pending' || data.status === 'running';
          const isRecentFailure = data.status === 'failed' && ageMs < FAILED_RESUME_WINDOW_MS;
          const shouldResume = isOpen || isRecentFailure;

          if (shouldResume) {
            logger.info('[useBookPipeline] resuming pipeline', {
              context: 'useBookPipeline',
              metadata: {
                bookId: resumeForBookId,
                pipelineId: data.id,
                status: data.status,
                currentPhase: data.current_phase,
                subPhase: data.sub_phase,
                ageMinutes: Math.round(ageMs / 60_000),
                resumeReason: isOpen ? 'open' : 'recent-failure',
              },
            });
            setJobId(data.id);
          }
        }
        // Mark resolved AFTER setJobId so consumers that read both
        // `hasResolvedResume` and `jobId` in the same render see a
        // consistent "resolved with id X" or "resolved with no candidate".
        setHasResolvedResume(true);
      } catch (err) {
        logger.error('[useBookPipeline] resume crashed', {
          context: 'useBookPipeline',
          metadata: { bookId: resumeForBookId },
          error: err instanceof Error ? err.message : String(err),
        });
        if (!cancelled) setHasResolvedResume(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resumeForBookId, jobId]);

  // Map the mapper-output to the legacy `AgentProgressState` shape so the
  // rest of the UI stays unchanged. Returning null while the parent row
  // hasn't loaded mirrors the pre-Pattern-B contract.
  const progress: AgentProgressState | null = jobId && job.status
    ? viewToLegacyState(job.view)
    : null;

  const start = useCallback(async (bookId: string, opts: BookPipelineOptions): Promise<string> => {
    // Prevent double-start while pipeline is already running
    if (jobId && progress?.status !== 'COMPLETED' && progress?.status !== 'ERROR') {
      return jobId;
    }

    setError(null);

    const res = await apiFetch('/api/agent/book-pipeline/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId,
        concept: opts.concept,
        options: opts.options,
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const msg = data.error?.message || `Failed to start Book pipeline (${res.status})`;
      setError(msg);
      throw new Error(msg);
    }

    const data = await res.json();
    // Legacy format: { data: { jobId } } — new initiate format: { jobId } (top-level).
    const newJobId = (data.jobId ?? data.data?.jobId) as string;
    setJobId(newJobId);
    return newJobId;
  }, [jobId, progress?.status]);

  const isRunning =
    progress !== null &&
    progress.status !== 'COMPLETED' &&
    progress.status !== 'ERROR';

  return {
    start,
    progress,
    isRunning,
    error: error ?? job.error,
    jobId,
    /**
     * False until the mount-time resume lookup has settled (either with
     * a jobId or with no candidate). Symmetric with
     * `useStorySparkPipeline.hasResolvedResume`. Consumers that need a
     * deterministic "is there a running pipeline for this book?" answer
     * before deciding what initial UI to render should wait for this —
     * otherwise they race against the resume DB query.
     *
     * The Whiteboard page-level bootstrap gate currently doesn't need
     * this (it uses a multi-condition ready check including
     * `bookPipeline.isRunning`), but exposing it keeps the wrapper-hook
     * API consistent across pipeline kinds.
     */
    hasResolvedResume,
  };
}
