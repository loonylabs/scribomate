/**
 * jobBackgroundToast — central place for the "running in background" toast.
 *
 * Used by `postViaJobPipeline` (in `runLLMJob.ts`) when the frontend hits its
 * 5-minute timeout but the backend worker is still going. We show one short,
 * informative toast and reject the promise with `JobBackgroundError` so the
 * caller's existing error path (loading-spinner off, state reset) runs
 * normally — without showing a misleading "Fehler" toast on top.
 *
 * Why a separate module: keeps the toast text + i18n keys in one place,
 * avoids cyclic imports between `runLLMJob.ts` and the toast context, and
 * makes it possible to suppress the toast in tests via a single mock.
 */

import { showGlobalToast } from '@/lib/contexts/ToastContext';
import { logger } from '@/lib/logging';
import { JobBackgroundError } from './JobBackgroundError';

const LOG_CTX = 'JobBackground';

/**
 * Show the "running in background" toast and log the event. Idempotent —
 * safe to call repeatedly; the global toast deduplicates by id internally.
 *
 * @param jobId        The `sys_jobs_llm` row id that is still running.
 * @param initiateUrl  The originating `/initiate` URL (for logger).
 * @param context      Optional caller-supplied context label.
 */
export function showJobBackgroundToast(
  jobId: string,
  initiateUrl: string,
  context?: string
): void {
  showGlobalToast({
    type: 'info',
    title: 'Läuft im Hintergrund',
    message:
      'Der Job ist länger als erwartet. Lade die Seite in 1-2 Minuten neu — das Resultat ist dann verfügbar.',
    duration: 10_000,
  });

  logger.warn('Job exceeded frontend timeout — backend continues', {
    context: context ?? LOG_CTX,
    metadata: { jobId, initiateUrl },
  });
}

/**
 * Caller-side helper for code paths that want to short-circuit on
 * `JobBackgroundError` without re-emitting an error toast.
 *
 * Returns `true` if the error was a `JobBackgroundError` (caller should
 * treat it as "no result, but not really a failure either"); `false`
 * otherwise (caller should propagate / handle the error normally).
 *
 * The toast was already shown at the rejection site — this helper does
 * NOT re-show it.
 */
export function isBackgroundJobSignal(err: unknown): err is JobBackgroundError {
  return err instanceof JobBackgroundError;
}
