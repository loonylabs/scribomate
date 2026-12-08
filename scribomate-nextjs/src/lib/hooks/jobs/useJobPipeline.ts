'use client';

/**
 * useJobPipeline — canonical frontend entry point for /initiate LLM jobs.
 *
 * Wraps `postViaJobPipeline` + `useInsufficientCreditsToast` into one hook
 * with a discriminated result. Callers no longer have to write `try { ... }
 * catch (err) { if (err instanceof InsufficientCreditsError) … }` — the hook
 * does that centrally.
 *
 * **Migration strategy:** all ~17 direct callers of `postViaJobPipeline` are
 * to be moved to `useJobPipeline` step by step. Before the refactor there
 * were 3 parallel 402 patterns; afterwards `useJobPipeline` is the one
 * canonical path for Realtime-based LLM jobs.
 *
 * **When NOT to use:**
 * - Direct fetch without Realtime (`useExportSectionAudio`, `useExportPDF`):
 *   these call `/initiate` with raw `fetch` + polling, not via the job helper.
 *   Pattern: `parseApiErrorBody` + `useInsufficientCreditsToast` inline.
 * - Service layer outside React (pipeline helpers such as
 *   `runCharacterExtractionPipeline`): throws `InsufficientCreditsError`,
 *   the hook caller catches it + calls `notifyCredits`.
 * - Sync-style "submit and forget" (Story Spark `submitSparkInitiate`):
 *   discriminated return inline.
 *
 * **The 402 envelope convention is documented in
 * `docs/architecture/llm-jobs.md`.**
 *
 * Usage:
 * ```ts
 * const runPipeline = useJobPipeline();
 * const result = await runPipeline<MyResultType>(
 *   '/api/foo/initiate',
 *   { ...body },
 *   'MyContextName',
 * );
 * if (!result.ok) {
 *   if (result.reason === 'insufficient-credits') return; // toast shown
 *   showError(result.message);
 *   return;
 * }
 * // result.data, result.quotaInfo, result.isCached available
 * ```
 */

import { useCallback } from 'react';
import {
  postViaJobPipeline,
  type JobPipelineQuotaInfo,
  type PostViaJobPipelineOptions,
} from '@/lib/services/runLLMJob';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';

export type JobPipelineHookResult<T> =
  | {
      ok: true;
      data: T;
      quotaInfo: JobPipelineQuotaInfo;
      isCached?: boolean;
    }
  | {
      ok: false;
      reason: 'insufficient-credits';
    }
  | {
      ok: false;
      reason: 'error';
      message: string;
      error: unknown;
    };

export function useJobPipeline() {
  const notifyCredits = useInsufficientCreditsToast();

  return useCallback(
    async <T = Record<string, unknown>>(
      initiateUrl: string,
      body: unknown,
      context: string,
      options: Omit<PostViaJobPipelineOptions, 'context'> = {}
    ): Promise<JobPipelineHookResult<T>> => {
      try {
        const result = await postViaJobPipeline<T>(initiateUrl, body, {
          ...options,
          context,
        });
        return {
          ok: true,
          data: result.data,
          quotaInfo: result.quotaInfo,
          isCached: result.isCached,
        };
      } catch (err) {
        if (err instanceof InsufficientCreditsError) {
          notifyCredits(err);
          return { ok: false, reason: 'insufficient-credits' };
        }
        return {
          ok: false,
          reason: 'error',
          message: err instanceof Error ? err.message : String(err),
          error: err,
        };
      }
    },
    [notifyCredits]
  );
}
