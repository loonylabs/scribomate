/**
 * JobStatusBanner (R42 / lj03)
 *
 * Generic banner for displaying the current state of a job (LLM, Pipeline,
 * or Export). Renders nothing for `completed` and `null` (let the consumer
 * surface success state itself, e.g. by rendering the result).
 *
 * Designed to be composed with `useJob`:
 *   const { status, error, refetch } = useJob(jobId, 'sys_jobs_llm');
 *   <JobStatusBanner status={status} error={error} onRetry={refetch} />
 *
 * Accessibility: `role="status"` + `aria-live="polite"` so screen readers
 * announce status changes without interrupting current speech.
 */

'use client';

import { useTranslation } from 'react-i18next';
import { Loader2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import type { JobStatus } from '@/lib/hooks/jobs';

interface Props {
  status: JobStatus | null;
  error?: string | null;
  /** Optional retry callback — surfaces a "Try again" button on failure */
  onRetry?: () => void;
  /** Optional className for layout customization */
  className?: string;
}

export function JobStatusBanner({ status, error, onRetry, className }: Props) {
  const { t } = useTranslation();

  // Hide on terminal-success or no-state — caller should render the actual result
  if (!status || status === 'completed') return null;

  if (status === 'failed') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={[
          'flex items-center gap-3 rounded-md border border-border bg-panel p-3',
          className ?? '',
        ].join(' ')}
      >
        <AlertCircle className="h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-text-primary font-medium">
            {t('jobs.status.failed')}
          </p>
          {error && (
            <p className="text-xs text-text-secondary mt-0.5 break-words">{error}</p>
          )}
        </div>
        {onRetry && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onRetry}
            aria-label={t('jobs.cta.retry')}
          >
            {t('jobs.cta.retry')}
          </Button>
        )}
      </div>
    );
  }

  // pending | running
  return (
    <div
      role="status"
      aria-live="polite"
      className={[
        'flex items-center gap-3 rounded-md border border-border bg-panel p-3',
        className ?? '',
      ].join(' ')}
    >
      <Loader2 className="h-5 w-5 shrink-0 animate-spin text-text-secondary" aria-hidden="true" />
      <p className="text-sm text-text-secondary">
        {status === 'pending' ? t('jobs.status.pending') : t('jobs.status.running')}
      </p>
    </div>
  );
}
