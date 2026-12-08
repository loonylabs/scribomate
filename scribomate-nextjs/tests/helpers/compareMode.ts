/**
 * Compare-Mode Helper (R42 / lj04)
 *
 * Re-usable test helper for verifying that the legacy synchronous route
 * (`POST /api/<x>/create`) and the new job-based route
 * (`POST /api/<x>/create/initiate` + worker) produce equivalent results:
 *
 *   - Both responses validate against the same Zod schema
 *   - Credit deduction matches within a tolerance (default 5%)
 *   - Optional: domain-table state matches after both calls
 *
 * Used by Stories lj04-lj09 — keep the API stable.
 */

import { z } from 'zod';
import { expect } from 'vitest';
import { waitForLLMJobCompletion, type LLMJobRow } from './jobWait';

export interface CompareModeOptions<TResult> {
  /** Zod schema both old and new responses must satisfy. */
  responseSchema: z.ZodSchema<TResult>;
  /** Tolerance for credit comparison as a fraction (0.05 = 5%). Default: 0.05. */
  creditTolerance?: number;
  /** Skip credit-deduction comparison entirely (e.g. for paths that don't deduct). */
  skipCreditComparison?: boolean;
  /** Optional: assert that some external (domain-table) state is identical after each path. */
  domainAssertion?: (oldResult: TResult, newResult: TResult) => void | Promise<void>;
  /** Timeout for the new-route worker (defaults to 30s — overrideable for slow LLMs). */
  newRouteTimeoutMs?: number;
}

export interface CompareModeReport<TResult> {
  oldResponse: { status: number; body: unknown };
  newResponse: { initiateStatus: number; jobRow: LLMJobRow };
  oldResult: TResult;
  newResult: TResult;
  /** |oldCredits - newCredits| / oldCredits — 0 when no credits compared. */
  creditDifference: number;
}

/**
 * Run both routes with the same input and assert equivalence.
 *
 * The old-route handler is a function `(req: Request) => Promise<Response>`
 * (matches Next.js POST handler signature). Same for the new initiate handler.
 *
 * @returns A structured report; throws assertions when expectations fail.
 */
export async function runCompareMode<TResult>(
  input: unknown,
  oldRouteHandler: (req: Request) => Promise<Response>,
  newRouteInitiateHandler: (req: Request) => Promise<Response>,
  options: CompareModeOptions<TResult>
): Promise<CompareModeReport<TResult>> {
  const tolerance = options.creditTolerance ?? 0.05;
  const newTimeout = options.newRouteTimeoutMs ?? 30_000;

  // --- Run old path ---
  const oldRes = await oldRouteHandler(buildJsonRequest('/api/legacy', input));
  expect(oldRes.status, 'old-route status').toBe(200);
  const oldBody = await oldRes.json();

  // --- Run new path: initiate + wait for worker completion ---
  const initRes = await newRouteInitiateHandler(buildJsonRequest('/api/initiate', input));
  expect(initRes.status, 'new-route initiate status').toBe(200);
  const initJson = (await initRes.json()) as { jobId: string };
  expect(initJson.jobId, 'new-route returned jobId').toBeTruthy();

  const finalJob = await waitForLLMJobCompletion(initJson.jobId, { timeoutMs: newTimeout });
  expect(finalJob.status, 'new-route worker terminal status').toBe('completed');

  // --- Schema validation ---
  // Old payload shape: { success: true, data: { ...result, quotaInfo } } — we strip quotaInfo
  const oldData = stripQuotaInfo((oldBody?.data ?? oldBody) as Record<string, unknown>);
  const oldParsed = options.responseSchema.safeParse(oldData);
  expect(oldParsed.success, `old-route schema validation: ${oldParsed.success ? '' : JSON.stringify(oldParsed.error?.issues)}`).toBe(true);

  const newParsed = options.responseSchema.safeParse(finalJob.result_data);
  expect(newParsed.success, `new-route schema validation: ${newParsed.success ? '' : JSON.stringify(newParsed.error?.issues)}`).toBe(true);

  if (!oldParsed.success || !newParsed.success) {
    throw new Error('Schema validation failed — see above expectations');
  }

  // --- Credit comparison ---
  let creditDifference = 0;
  if (!options.skipCreditComparison) {
    const oldCredits = (oldBody?.data?.quotaInfo?.creditsUsed ?? oldBody?.quotaInfo?.creditsUsed ?? 0) as number;
    const newCredits = finalJob.credits_actual ?? 0;
    creditDifference = oldCredits === 0 ? 0 : Math.abs(oldCredits - newCredits) / oldCredits;
    expect(
      creditDifference,
      `credit difference within tolerance (old=${oldCredits}, new=${newCredits}, diff=${(creditDifference * 100).toFixed(2)}%)`
    ).toBeLessThanOrEqual(tolerance);
  }

  // --- Domain-table assertion (optional) ---
  if (options.domainAssertion) {
    await options.domainAssertion(oldParsed.data, newParsed.data);
  }

  return {
    oldResponse: { status: oldRes.status, body: oldBody },
    newResponse: { initiateStatus: initRes.status, jobRow: finalJob },
    oldResult: oldParsed.data,
    newResult: newParsed.data,
    creditDifference,
  };
}

function buildJsonRequest(url: string, input: unknown): Request {
  return new Request(`http://localhost${url}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

function stripQuotaInfo(data: Record<string, unknown>): Record<string, unknown> {
  if (!data || typeof data !== 'object') return data;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { quotaInfo, ...rest } = data;
  return rest;
}
