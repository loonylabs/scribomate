/**
 * JobBackgroundError — non-fatal signal that a job is still running on the
 * server after the frontend Promise has hit its timeout window.
 *
 * Background (R42 pre-prod audit, 2026-04-30):
 *   `postViaJobPipeline` defaults to a 5-minute hard timeout. When that
 *   triggers, the backend worker is **still running** — the LLM call may
 *   succeed and the result will be persisted to the domain table + credits
 *   committed regardless of the frontend disconnect.
 *
 *   Throwing a generic `Error('Job timed out')` makes the user see "Fehler"
 *   while the work actually succeeds. This error type lets us distinguish
 *   that case so callers can show "running in background, refresh later"
 *   instead of an error toast.
 *
 *   The `runLLMJob.postViaJobPipeline` helper itself shows the global
 *   background-toast at the timeout site, so individual callers do not need
 *   to do anything except let their existing `try/catch` handle the rejected
 *   promise (state reset, spinner off — same as a regular failure).
 */

export class JobBackgroundError extends Error {
  /** Job-id of the row in `sys_jobs_llm` that is still running. */
  readonly jobId: string;
  /** The originating `/initiate` URL (for logger / debugging). */
  readonly initiateUrl: string;

  constructor(jobId: string, initiateUrl: string) {
    super(
      `Job ${jobId} is still running in the background after the frontend timeout (${initiateUrl})`
    );
    this.name = 'JobBackgroundError';
    this.jobId = jobId;
    this.initiateUrl = initiateUrl;
    // Restore prototype so `instanceof` works after transpilation.
    Object.setPrototypeOf(this, JobBackgroundError.prototype);
  }
}

export function isJobBackgroundError(err: unknown): err is JobBackgroundError {
  return err instanceof JobBackgroundError;
}
