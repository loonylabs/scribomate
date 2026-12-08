/**
 * Eval harness — full run + report (opt-in via EVAL_LLM=true).
 * vitest wrapper, because run.ts/report.ts use `@/` imports (alias + .env.local
 * via tests/setup.ts). Env knobs: see eval/run.ts.
 *
 * Example (native models only, cheap first round):
 *   EVAL_LLM=true EVAL_PRIMARY_JUDGE_ONLY=1 \
 *   EVAL_ONLY=gemini-3.5-flash,gemini-3.1-flash-lite,gemini-3.0-flash,kimi-k2.5 \
 *   EVAL_SAMPLES=1 EVAL_SEEDS_LIMIT=1 EVAL_TURNS=2 \
 *   GOOGLE_CLOUD_PROJECT=<your-gcp-project> GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *   npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/eval-run.live.test.ts
 */
import { describe, it, expect, beforeAll } from 'vitest';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

import { runEval } from '../../../eval/run';
import { generateReport } from '../../../eval/report';

const RUN = process.env.EVAL_LLM === 'true';

describe.skipIf(!RUN)('Eval-Run + Report', () => {
  // Set the local DB env ONLY here (not at module level — that would redirect the whole
  // vitest suite to the real DB and break the auth-mock tests).
  beforeAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_KEY;
  });

  it('führt Eval aus und rendert Leaderboard', async () => {
    const { ok, total, judgeOnly, generateOnly } = await runEval();
    console.log(`Eval fertig (judgeOnly=${judgeOnly}, generateOnly=${generateOnly}): ${ok}/${total} neue Scores`);
    await generateReport();
    // Resume-tolerant: on a complete resume (everything already generated/graded) or with
    // EVAL_GENERATE_ONLY, this run produces 0 NEW scores — that is a success,
    // not an empty result. The run just must not THROW; validity is checked on the leaderboard.
    expect(total).toBeGreaterThanOrEqual(0);
    expect(ok).toBeGreaterThanOrEqual(0);
  }, 10_800_000); // up to 3 h — a faithful 8-round brainstorm with slow models (Kimi) needs that;
  // resume makes the limit uncritical anyway (a re-run continues, incremental append).
});
