/**
 * useGenerateGenre
 *
 * Wrapper hook around `useJob<TResult>` + `/initiate` POST. Posts the request,
 * subscribes to the resulting `sys_jobs_llm` row via Realtime, exposes the
 * worker's progress / result through React state.
 *
 * Usage:
 *   const { generate, data, isLoading, isFailed, error } = useGenerateGenre();
 *   await generate({ userInstruction: 'Fantasy', model: '...', bookLanguage: 'en' });
 */

'use client';

import { useState, useCallback } from 'react';
import { useJob } from '@/lib/hooks/jobs';
import { parseApiErrorBody } from '@/lib/api/parseApiError';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
export interface GenerateGenreInput {
  userInstruction: string;
  model: string;
  bookLanguage: 'de' | 'en';
  temperaturePreset?: 'balanced' | 'creative' | 'wild';
  reasoningEffort?: 'none' | 'low' | 'medium';
  scribomateBookData?: Record<string, unknown>;
}

export interface Genre {
  name: string;
  description: string;
  coreElements?: string[];
  [key: string]: unknown;
}

export interface GenerateGenreResult {
  genres: Genre[];
}

export interface UseGenerateGenreReturn {
  /** Trigger a generation. Returns `null` for the new path (result arrives via Realtime), the result for the legacy path. */
  generate: (input: GenerateGenreInput) => Promise<GenerateGenreResult | null>;
  /** Reset the hook state (clears jobId, data, error). */
  reset: () => void;
  /** True when initiating or while the job is pending/running. */
  isLoading: boolean;
  /** True when status='completed'. */
  isCompleted: boolean;
  /** True when status='failed'. */
  isFailed: boolean;
  /** Error message if failed. */
  error: string | null;
  /** Result data if completed. */
  data: GenerateGenreResult | null;
}

export function useGenerateGenre(): UseGenerateGenreReturn {
  const notifyCredits = useInsufficientCreditsToast();
  const [jobId, setJobId] = useState<string | null>(null);
  const [initiateError, setInitiateError] = useState<string | null>(null);

  const job = useJob<GenerateGenreResult>(jobId, 'sys_jobs_llm', {
    toastOnComplete: false,
  });

  const generate = useCallback(
    async (input: GenerateGenreInput): Promise<GenerateGenreResult | null> => {
      // Reset prior state so consumers do not see stale data
      setInitiateError(null);
      setJobId(null);

      // initiate + subscribe via useJob
      const res = await apiFetch('/api/ai/genre/create/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as unknown;
        const apiError = parseApiErrorBody(res.status, body);
        if (notifyCredits(apiError)) {
          // Insufficient credits — toast with CTA is shown; caller sees null
          // result and isFailed=false (no failed UI state).
          return null;
        }
        // notifyCredits returned false → apiError.kind is guaranteed 'unknown'
        // (the 'insufficient-credits' kind is consumed by the branch above).
        const message =
          apiError.kind === 'unknown' ? apiError.message : 'Unknown error';
        logger.error('useGenerateGenre — initiate failed', {
          context: 'useGenerateGenre',
          metadata: { status: res.status },
          error: message,
        });
        setInitiateError(message);
        throw new Error(message);
      }

      const json = await res.json();
      const newJobId = json.jobId as string;
      setJobId(newJobId);
      // Result will be delivered async via Realtime; useJob.data updates the consumer
      return null;
    },
    [notifyCredits]
  );

  const reset = useCallback(() => {
    setJobId(null);
    setInitiateError(null);
  }, []);

  return {
    generate,
    reset,
    isLoading: job.isLoading,
    isCompleted: job.status === 'completed',
    isFailed: job.status === 'failed' || !!initiateError,
    error: job.error ?? initiateError,
    data: job.data,
  };
}
