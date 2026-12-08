/**
 * useIllustratedBookLitePipeline
 *
 * Thin wrapper around the generic `usePipelineJob<T>` hook + the
 * `illustratedBookLiteMapper`. Same shape as `useStorySparkPipeline`:
 *   1. `start({ bookId, styleId })` POSTs to the initiate route and stores
 *      the resulting pipelineId so the generic hook attaches Realtime.
 *   2. `resumeForBookId` looks up the most recent pending/running pipeline
 *      for a given book on mount — closing/reopening the tab picks up where
 *      the user left off.
 *   3. For 'completed' jobs found on resume: sets `isCompletedFromResume`
 *      instead of `pipelineId` — this avoids routing a dead job through
 *      usePipelineJob (which would start polling/Realtime and create an
 *      infinite request loop).
 *   4. `hasResolvedResume` — false until the mount-time lookup settles.
 */

'use client';

import { useState, useCallback, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import { usePipelineJob } from '@/lib/hooks/jobs/usePipelineJob';
import { parseApiErrorBody } from '@/lib/api/parseApiError';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import {
  illustratedBookLiteMapper,
  type IllustratedBookLiteProgressViewModel,
} from '@/lib/services/illustration/illustratedBookLiteMapper';

import { apiFetch } from '@/lib/api/apiFetch';
export type { IllustratedBookLiteProgressViewModel };

export interface IllustratedBookLiteStartInput {
  bookId: string;
  styleId: string;
  confirmedOverwrite?: boolean;
}

export interface UseIllustratedBookLitePipelineReturn {
  pipelineId: string | null;
  status: 'pending' | 'running' | 'completed' | 'failed' | null;
  progress: IllustratedBookLiteProgressViewModel;
  isLoading: boolean;
  isCompleted: boolean;
  isFailed: boolean;
  error: string | null;
  hasResolvedResume: boolean;
  start: (input: IllustratedBookLiteStartInput) => Promise<string | null>;
  reset: () => void;
}

// Static ViewModel for a pipeline that completed in a previous session.
// Never goes through usePipelineJob — that would start polling a dead job.
const DONE_VM: IllustratedBookLiteProgressViewModel = {
  currentPhase: 'done',
  currentStepLabel: '',
  currentStepNumber: 0,
  totalSteps: 0,
  generationProgress: 100,
  steps: [],
  failedStep: null,
};

export function useIllustratedBookLitePipeline(options: {
  resumeForBookId?: string;
} = {}): UseIllustratedBookLitePipelineReturn {
  const { resumeForBookId } = options;
  const [pipelineId, setPipelineId] = useState<string | null>(null);
  // Set when resume finds a completed job — avoids usePipelineJob polling loop.
  const [isCompletedFromResume, setIsCompletedFromResume] = useState(false);
  const [hasResolvedResume, setHasResolvedResume] = useState(false);
  const notifyCredits = useInsufficientCreditsToast();

  const job = usePipelineJob({ pipelineId, mapper: illustratedBookLiteMapper });

  // Resume on mount: find the most-recent open or completed pipeline for this book.
  useEffect(() => {
    if (!resumeForBookId) {
      setHasResolvedResume(true);
      return;
    }
    if (pipelineId || isCompletedFromResume) {
      setHasResolvedResume(true);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('sys_jobs_pipeline')
          .select('id, status')
          .eq('kind', 'illustrated-book-lite')
          .eq('book_id', resumeForBookId)
          .in('status', ['pending', 'running', 'completed'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (cancelled) return;
        if (error) {
          logger.warn('[useIllustratedBookLitePipeline] resume lookup failed', {
            context: 'useIllustratedBookLitePipeline',
            metadata: { bookId: resumeForBookId, error: error.message },
          });
          setHasResolvedResume(true);
          return;
        }
        if (data?.id) {
          if (data.status === 'completed') {
            logger.info('[useIllustratedBookLitePipeline] previous session completed', {
              context: 'useIllustratedBookLitePipeline',
              metadata: { bookId: resumeForBookId, pipelineId: data.id },
            });
            setIsCompletedFromResume(true);
          } else {
            logger.info('[useIllustratedBookLitePipeline] resuming pipeline', {
              context: 'useIllustratedBookLitePipeline',
              metadata: { bookId: resumeForBookId, pipelineId: data.id },
            });
            setPipelineId(data.id);
          }
        }
        setHasResolvedResume(true);
      } catch (err) {
        logger.error('[useIllustratedBookLitePipeline] resume crashed', {
          context: 'useIllustratedBookLitePipeline',
          metadata: { bookId: resumeForBookId },
          error: err instanceof Error ? err.message : String(err),
        });
        if (!cancelled) setHasResolvedResume(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resumeForBookId, pipelineId, isCompletedFromResume]);

  const start = useCallback(
    async (input: IllustratedBookLiteStartInput): Promise<string | null> => {
      setIsCompletedFromResume(false);
      const res = await apiFetch('/api/ai/illustration/illustrated-book-lite/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as unknown;
        const apiError = parseApiErrorBody(res.status, body);
        if (notifyCredits(apiError)) return null;
        const message =
          apiError.kind === 'unknown'
            ? apiError.message
            : 'illustrated-book-lite initiate failed';
        throw new Error(`illustrated-book-lite initiate failed (${res.status}): ${message}`);
      }
      const json = (await res.json()) as { jobId: string };
      setPipelineId(json.jobId);
      return json.jobId;
    },
    [notifyCredits],
  );

  const reset = useCallback(() => {
    setPipelineId(null);
    setIsCompletedFromResume(false);
  }, []);

  const isCompleted = job.isCompleted || isCompletedFromResume;

  return {
    pipelineId,
    status: isCompletedFromResume ? 'completed' : job.status,
    progress: isCompletedFromResume && !pipelineId ? DONE_VM : job.view,
    isLoading: job.isLoading,
    isCompleted,
    isFailed: job.isFailed,
    error: job.error,
    hasResolvedResume,
    start,
    reset,
  };
}
