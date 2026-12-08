'use client';

/**
 * useMiraInitiate — wraps POST /api/mira-cards/{tonight,builder}/initiate.
 *
 * Equivalent of submitSparkInitiate but as a hook (more idiomatic for the
 * Mira pages which need React-state-driven submitting indicator).
 *
 * In-flight de-dup per mode (defence-in-depth — button should also disable
 * via local state).
 *
 * The route returns the standard pipeline-initiate response: `{ jobId, ... }`
 * which the caller can feed to SparkPipelineProgress / MiraPipelineProgress
 * to render the inline progress + celebration sequence.
 */

import { useCallback, useState } from 'react';
import { logger } from '@/lib/logging';
import { parseApiErrorBody, type ApiError } from '@/lib/api/parseApiError';

import { apiFetch } from '@/lib/api/apiFetch';
export type MiraMode = 'tonight' | 'builder';

export type MiraInitiateResult =
  | { ok: true; jobId: string; bookId?: string }
  | { ok: false; apiError: ApiError };

export interface MiraInitiateArgs {
  mode: MiraMode;
  body: Record<string, unknown>;
}

const inflight = new Map<MiraMode, Promise<MiraInitiateResult>>();

async function submit(args: MiraInitiateArgs): Promise<MiraInitiateResult> {
  const existing = inflight.get(args.mode);
  if (existing) return existing;

  const promise = (async (): Promise<MiraInitiateResult> => {
    try {
      const res = await apiFetch(`/api/mira-cards/${args.mode}/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(args.body),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as unknown;
        return { ok: false, apiError: parseApiErrorBody(res.status, body) };
      }
      const data = (await res.json()) as { jobId: string; bookId?: string };
      return { ok: true, jobId: data.jobId, bookId: data.bookId };
    } catch (err) {
      logger.error(`[mira-cards/${args.mode}] Submit failed`, {
        context: `MiraCards${args.mode}`,
        error: String(err),
      });
      return {
        ok: false,
        apiError: { kind: 'unknown', status: 0, message: String(err) },
      };
    }
  })();

  inflight.set(args.mode, promise);
  void promise.finally(() => inflight.delete(args.mode));
  return promise;
}

export function useMiraInitiate() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const initiate = useCallback(async (args: MiraInitiateArgs): Promise<MiraInitiateResult> => {
    setIsSubmitting(true);
    setError(null);
    try {
      const result = await submit(args);
      if (!result.ok) {
        setError(result.apiError);
      }
      return result;
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  return { initiate, isSubmitting, error };
}
