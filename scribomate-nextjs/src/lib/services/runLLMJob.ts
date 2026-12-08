/**
 * runLLMJob — Service-Layer Helper for the LLMJobOrchestrator pipeline (R42)
 *
 * Posts to a `/initiate` endpoint, subscribes to Supabase Realtime for the
 * resulting `sys_jobs_llm` row, and returns the result_data once the job
 * reaches a terminal state. Promise-based API — drop-in for service-layer
 * callers that previously expected a synchronous fetch result.
 *
 * Realtime-first per master-plan (lj00) — no setInterval polling. The flow:
 *   1. POST /initiate → jobId
 *   2. Open Realtime channel `job_sys_jobs_llm_<id>`
 *   3. After SUBSCRIBED → initial fetch via /api/jobs/llm/<id>/status
 *      (closes the race-condition window where the job completes between
 *      INSERT and our subscribe)
 *   4. If already terminal → resolve immediately, unsubscribe
 *   5. Else → wait for postgres_changes UPDATE events
 *   6. On timeout → reject + cleanup channel
 *
 * Used by all service-layer R42 migrations (lj04 bookCreator, lj05 generic,
 * lj06 sectionCreator + illustration, lj07 cover/seo/translation/whiteboard).
 */

import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import { jobRowSchema, type JobRow } from '@/lib/api/schemas/jobs.schema';
import { apiFetch } from '@/lib/api/apiFetch';
import { InsufficientCreditsError, parseApiErrorBody } from '@/lib/api/parseApiError';
import {
  handleOfflineFetchError,
  isFetchNetworkError,
} from '@/lib/hooks/pwa/handleOfflineFetchError';
import { JobBackgroundError } from './jobs/JobBackgroundError';
import { showJobBackgroundToast } from './jobs/jobBackgroundToast';

export interface JobPipelineQuotaInfo {
  creditsUsed?: number;
  costDollars?: number;
}

export interface JobPipelineResult<T> {
  data: T;
  quotaInfo: JobPipelineQuotaInfo;
  /**
   * `true` when the /initiate route resolved via a `preValidate` cache-hit
   * short-circuit (R91). No job was created, no credits were charged, and
   * the result was returned synchronously. Frontends typically suppress
   * the success-toast in this case.
   */
  isCached?: boolean;
}

export interface PostViaJobPipelineOptions {
  /** Total timeout in ms (default 300_000 = 5 min). Pro/Reasoning models can take 60-90s. */
  timeoutMs?: number;
  /** Optional context label for logger output. */
  context?: string;
}

function rowToResult<T>(row: JobRow): JobPipelineResult<T> {
  return {
    data: (row.result_data ?? ({} as T)) as T,
    quotaInfo: {
      creditsUsed: row.credits_actual ?? undefined,
      costDollars: row.cost_dollars ?? undefined,
    },
  };
}

export async function postViaJobPipeline<T = Record<string, unknown>>(
  initiateUrl: string,
  body: unknown,
  options: PostViaJobPipelineOptions = {}
): Promise<JobPipelineResult<T>> {
  const ctx = options.context ?? 'runLLMJob';
  const timeoutMs = options.timeoutMs ?? 300_000;

  // 1. POST /initiate — get jobId.
  // The fetch() itself can throw a TypeError when the browser has no
  // network — surface that as a user-visible "offline" toast via the
  // PWA helper instead of letting the generic error bubble.
  let initRes: Response;
  try {
    initRes = await apiFetch(initiateUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (isFetchNetworkError(err)) {
      handleOfflineFetchError();
    }
    throw err;
  }
  if (!initRes.ok) {
    // Read body once to allow structured 402-detection AND preserve the raw
    // text for the generic-error log + throw.
    const text = await initRes.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Non-JSON body — fall through to generic error.
    }
    const apiError = parseApiErrorBody(initRes.status, parsed);
    if (apiError.kind === 'insufficient-credits') {
      logger.warn('postViaJobPipeline — insufficient credits', {
        context: ctx,
        metadata: {
          initiateUrl,
          creditsRequired: apiError.creditsRequired,
          creditsRemaining: apiError.creditsRemaining,
        },
      });
      throw new InsufficientCreditsError(
        apiError.creditsRequired,
        apiError.creditsRemaining,
      );
    }
    logger.error('postViaJobPipeline — initiate failed', {
      context: ctx,
      metadata: { initiateUrl, status: initRes.status },
      error: text,
    });
    throw new Error(`Initiate ${initRes.status}: ${text}`);
  }

  type InitiateBody =
    | { jobId: string; cached?: undefined }
    | {
        cached: true;
        data: unknown;
        quotaInfo?: { creditsUsed?: number; costDollars?: number };
      };
  const initJson = (await initRes.json()) as InitiateBody;

  // 1a. Cache-hit short-circuit (R91) — preValidate resolved the request
  //     synchronously, no job was created. Resolve immediately, skip
  //     Realtime subscription.
  if ('cached' in initJson && initJson.cached === true) {
    return {
      data: initJson.data as T,
      quotaInfo: {
        creditsUsed: initJson.quotaInfo?.creditsUsed ?? 0,
        costDollars: initJson.quotaInfo?.costDollars ?? 0,
      },
      isCached: true,
    };
  }

  const { jobId } = initJson;

  // 2. Subscribe-first, then initial-fetch — Realtime via Supabase channel.
  const supabase = createClient();

  // Ensure the Realtime WebSocket uses a fresh JWT. After long idle periods
  // (>1h) the token expires; getSession() refreshes it and triggers
  // onAuthStateChange → realtime.setAuth(newToken). Without this, the first
  // Realtime subscription after expiry returns CHANNEL_ERROR.
  await supabase.auth.getSession();

  return new Promise<JobPipelineResult<T>>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase.channel(`job_sys_jobs_llm_${jobId}`);

    const finish = (
      action: () => void,
    ) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      void channel.unsubscribe();
      action();
    };

    const settleWithRow = (row: JobRow) => {
      if (row.status === 'completed') {
        finish(() => resolve(rowToResult<T>(row)));
      } else if (row.status === 'failed') {
        finish(() => reject(new Error(row.error_message ?? 'Job failed')));
      }
      // pending | running — keep waiting
    };

    const fetchInitial = async () => {
      try {
        const statusRes = await apiFetch(`/api/jobs/llm/${jobId}/status`);
        if (!statusRes.ok) {
          if (statusRes.status === 404) {
            finish(() => reject(new Error(`Job ${jobId} not found`)));
          } else {
            logger.warn('postViaJobPipeline — initial fetch non-ok', {
              context: ctx,
              metadata: { jobId, httpStatus: statusRes.status },
            });
          }
          return;
        }
        const json = (await statusRes.json()) as { success: boolean; data: unknown };
        const parsed = jobRowSchema.safeParse(json.data);
        if (!parsed.success) {
          logger.warn('postViaJobPipeline — invalid initial-fetch payload', {
            context: ctx,
            metadata: { jobId, errors: parsed.error.issues },
          });
          return;
        }
        settleWithRow(parsed.data);
      } catch (err) {
        logger.error('postViaJobPipeline — initial fetch failed', {
          context: ctx,
          metadata: { jobId },
          error: err instanceof Error ? err.message : String(err),
        });
      }
    };

    channel
      .on(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        'postgres_changes' as any,
        { event: 'UPDATE', schema: 'public', table: 'sys_jobs_llm', filter: `id=eq.${jobId}` },
        (payload: { new: unknown }) => {
          const parsed = jobRowSchema.safeParse(payload.new);
          if (!parsed.success) {
            logger.warn('postViaJobPipeline — invalid realtime payload', {
              context: ctx,
              metadata: { jobId, errors: parsed.error.issues },
            });
            return;
          }
          settleWithRow(parsed.data);
        }
      )
      .subscribe((subscribeStatus: string) => {
        if (subscribeStatus === 'SUBSCRIBED') {
          // Initial fetch happens AFTER subscribe is active — closes the
          // race-condition window where the job could complete between
          // INSERT and our subscription.
          void fetchInitial();
        } else if (subscribeStatus === 'CHANNEL_ERROR' || subscribeStatus === 'TIMED_OUT') {
          finish(() =>
            reject(
              new Error(`Realtime channel ${subscribeStatus} for job ${jobId} (${initiateUrl})`)
            )
          );
        }
      });

    // Hard timeout safeguard — backend worker continues running, so emit a
    // non-fatal `JobBackgroundError` (caller's existing error path resets
    // the loading state) plus a single global toast informing the user.
    // The result is still being persisted on the server; refreshing the
    // page after 1-2 min surfaces it via the normal data-load path.
    timer = setTimeout(() => {
      finish(() => {
        showJobBackgroundToast(jobId, initiateUrl, ctx);
        reject(new JobBackgroundError(jobId, initiateUrl));
      });
    }, timeoutMs);
  });
}
