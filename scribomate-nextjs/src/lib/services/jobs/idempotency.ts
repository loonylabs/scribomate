/**
 * Idempotency Guard for Job Orchestrators (R42 / lj02 + R104/R73)
 *
 * Prevents duplicate concurrent calls when a user double-clicks a wizard
 * button or a flaky network retries the same request.
 *
 * Two-layer protection (R104/R73):
 * 1. **DB-level (authoritative):** partial unique indexes on
 *    `sys_jobs_llm` and `sys_jobs_pipeline` guarantee at most one active
 *    row per (user, kind/use_case, hash). The `create_*_with_reservation`
 *    RPCs catch `unique_violation` and return the existing id with
 *    `already_existed=TRUE`. Race-safe even under truly concurrent
 *    INSERTs.
 * 2. **Application-level (fast-path optimization):** the helpers below
 *    do a SELECT before the RPC call. On a hit, the orchestrator
 *    short-circuits without touching the RPC at all (saves a roundtrip
 *    + avoids logging a unique_violation). On a miss, the RPC is the
 *    fallback that handles the race.
 *
 * Hash strategy:
 *   - Stable SHA-256 of the canonicalized JSON input.
 *   - Object key order is normalized so `{a:1,b:2}` and `{b:2,a:1}` hash
 *     identically. Arrays preserve order.
 */

import { createHash } from 'node:crypto';
import { logger } from '@/lib/logging';
import type { SupabaseServiceClient } from './types';
import type { UseCase } from '@/shared/config/usecase.config';

const LOG_CTX = 'JobIdempotency';

/** Active-window for idempotency match (in seconds). */
export const IDEMPOTENCY_WINDOW_SEC = 60;

/**
 * Compute a stable SHA-256 hash of a JSON value.
 *
 * Stable means: object key order is normalized so `{a:1,b:2}` and
 * `{b:2,a:1}` hash to the same string. Arrays preserve order.
 */
export function hashJSON(value: unknown): string {
  const canonical = stringifyStable(value);
  return createHash('sha256').update(canonical).digest('hex');
}

/**
 * Look up an active similar LLM job within the idempotency window.
 *
 * @returns The matching job row (id + status + credits_reserved) or null.
 */
export async function findActiveSimilarLLMJob(
  supabase: SupabaseServiceClient,
  userId: string,
  useCase: UseCase,
  promptHash: string
): Promise<{ id: string; status: string; credits_reserved: number } | null> {
  const cutoff = new Date(Date.now() - IDEMPOTENCY_WINDOW_SEC * 1000).toISOString();

  const { data, error } = await supabase
    .from('sys_jobs_llm')
    .select('id, status, credits_reserved')
    .eq('user_id', userId)
    .eq('use_case', useCase)
    .eq('prompt_hash', promptHash)
    .in('status', ['pending', 'running'])
    .gte('created_at', cutoff)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    logger.warn('Idempotency lookup failed — proceeding without dedup', {
      context: LOG_CTX,
      metadata: { userId, useCase, promptHash },
      error: error.message,
    });
    return null;
  }

  return data ?? null;
}

/**
 * Look up an active similar Pipeline within the idempotency window.
 *
 * Symmetric counterpart to `findActiveSimilarLLMJob` for the
 * `sys_jobs_pipeline` table. Used as the fast-path optimization before
 * `create_pipeline_with_reservation`. The RPC's `unique_violation` handler
 * is the authoritative race-safety layer — this helper just saves an
 * INSERT-attempt when we can already tell from a SELECT that one is
 * pointless.
 *
 * @returns The matching pipeline row (id + status + credits_reserved) or null.
 */
export async function findActiveSimilarPipelineJob(
  supabase: SupabaseServiceClient,
  userId: string,
  kind: string,
  inputHash: string
): Promise<{ id: string; status: string; credits_reserved: number } | null> {
  const cutoff = new Date(Date.now() - IDEMPOTENCY_WINDOW_SEC * 1000).toISOString();

  const { data, error } = await supabase
    .from('sys_jobs_pipeline')
    .select('id, status, credits_reserved')
    .eq('user_id', userId)
    .eq('kind', kind)
    .eq('input_hash', inputHash)
    .in('status', ['pending', 'running'])
    .gte('created_at', cutoff)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    logger.warn('Pipeline idempotency lookup failed — proceeding without fast-path dedup', {
      context: LOG_CTX,
      metadata: { userId, kind, inputHash },
      error: error.message,
    });
    return null;
  }

  return data ?? null;
}

/**
 * Stringify a JSON value with sorted object keys for stable hashing.
 * Handles nested objects and arrays. Drops `undefined` properties.
 */
function stringifyStable(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(stringifyStable).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts: string[] = [];
  for (const key of keys) {
    const v = obj[key];
    if (v === undefined) continue;
    parts.push(JSON.stringify(key) + ':' + stringifyStable(v));
  }
  return '{' + parts.join(',') + '}';
}
