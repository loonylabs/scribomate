/**
 * Job Wait Helper (R42 / lj04)
 *
 * Poll-until-terminal helper for tests. Used by Compare-Mode tests and
 * security tests that need to await background-worker completion.
 *
 * Returns the final job row (status='completed' | 'failed').
 * Throws if the timeout elapses with the job still pending/running.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

function admin(): SupabaseClient {
  return createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface LLMJobRow {
  id: string;
  status: string;
  book_id: string | null;
  result_data: unknown;
  error_message: string | null;
  credits_actual: number | null;
  credits_reserved: number;
  cost_dollars: number | null;
  model: string | null;
  provider: string | null;
}

export interface WaitOptions {
  /** Timeout in ms before throwing (default 15000 — generous for live LLM tests) */
  timeoutMs?: number;
  /** Polling interval in ms (default 100) */
  pollMs?: number;
}

/**
 * Wait for an LLM job to reach a terminal status (completed | failed).
 * @throws if the job stays in pending/running past the timeout
 */
export async function waitForLLMJobCompletion(
  jobId: string,
  options: WaitOptions = {}
): Promise<LLMJobRow> {
  const supabase = admin();
  const timeoutMs = options.timeoutMs ?? 15_000;
  const pollMs = options.pollMs ?? 100;
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const { data: job, error } = await supabase
      .from('sys_jobs_llm')
      .select('id, status, book_id, result_data, error_message, credits_actual, credits_reserved, cost_dollars, model, provider')
      .eq('id', jobId)
      .single();

    if (!error && job && (job.status === 'completed' || job.status === 'failed')) {
      return job as LLMJobRow;
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }

  throw new Error(`LLM job ${jobId} did not reach terminal status within ${timeoutMs}ms`);
}

/** Same for pipelines. */
export async function waitForPipelineCompletion(
  pipelineId: string,
  options: WaitOptions = {}
): Promise<{ id: string; status: string; error_message: string | null }> {
  const supabase = admin();
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pollMs = options.pollMs ?? 200;
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const { data, error } = await supabase
      .from('sys_jobs_pipeline')
      .select('id, status, error_message')
      .eq('id', pipelineId)
      .single();

    if (!error && data && (data.status === 'completed' || data.status === 'failed')) {
      return data;
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }

  throw new Error(`Pipeline ${pipelineId} did not complete within ${timeoutMs}ms`);
}
