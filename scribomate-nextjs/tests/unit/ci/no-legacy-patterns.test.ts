/**
 * R42-Closure CI guard — no `withQuotaTracking` anywhere.
 *
 * The legacy quota-tracking helper was deleted in the R42-Closure-Sweep
 * (Phase 5). New LLM call-sites must use:
 *   - `LLMJobOrchestrator` / `createLLMJobRoute` for /initiate routes
 *     (background worker, jobId returned synchronously, frontend Realtime)
 *   - `runStandaloneLLMJob` for embedded LLM sub-calls inside long-running
 *     export workers (sys_jobs_export)
 *   - `PipelineJobOrchestrator` for multi-step pipelines
 *     (Story Spark, Whiteboard Auto-Pilot)
 *
 * Both paths run atomic Pre-Deduction (reserve before LLM call,
 * commit/refund after) so Connection-Kill / Container-Crash never leaves
 * a "user paid but got nothing" or "we ate provider cost without billing"
 * gap.
 *
 * This test is now a hard ban. The whitelist is empty.
 *
 * See `docs/architecture/llm-jobs.md` for the full reference.
 */

import { describe, it, expect } from 'vitest';
import { relFilesWithLiteral, resolveSrcRoot } from './_scanSrc';

const SRC_ROOT = resolveSrcRoot(__dirname);

/**
 * Files that may still contain `withQuotaTracking` literally as text.
 * After Phase 5 this whitelist is empty — any new occurrence in src/
 * is a regression.
 */
const ACCEPTED_BASELINE: ReadonlyArray<string> = [];

const ACCEPTED: ReadonlySet<string> = new Set(ACCEPTED_BASELINE);

describe('CI Sanity: no withQuotaTracking in src/', () => {
  it('hard ban — no withQuotaTracking anywhere', () => {
    const hits = relFilesWithLiteral(SRC_ROOT, 'withQuotaTracking');
    const offenders = hits.filter((rel) => !ACCEPTED.has(rel)).sort();

    expect(
      offenders,
      'Found `withQuotaTracking` in src/. The R42-Closure-Sweep deleted ' +
      'this pattern. New LLM call-sites must use:\n' +
      '  - `LLMJobOrchestrator` / `createLLMJobRoute` for /initiate routes\n' +
      '  - `runStandaloneLLMJob` for embedded sub-calls in export workers\n' +
      '  - `PipelineJobOrchestrator` for multi-step pipelines\n' +
      'See docs/architecture/llm-jobs.md.\n' +
      'Offenders:\n' + offenders.map((f) => `  - ${f}`).join('\n'),
    ).toEqual([]);
  });
});
