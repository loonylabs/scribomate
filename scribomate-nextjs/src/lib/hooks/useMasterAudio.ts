/**
 * useMasterAudio
 *
 * Drives a single Master-Audio button instance: triggers
 * `POST /api/exports/audio-master/initiate`, then subscribes to Supabase
 * Realtime on `sys_jobs_export.id=eq.<jobId>` so the UI reflects status
 * transitions without polling. Failed and completed terminal states fire
 * the optional `onCompleted` callback so consumers can refresh the
 * surrounding audio status (e.g. `sectionAudio.refreshHistory()` from
 * `useExportSectionAudio`).
 *
 * Mirrors `useExportSectionAudio`'s subscription pattern but stays
 * single-job-scoped for a leaner per-button surface.
 *
 * @since AM03 (Master Button UI)
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { logger } from '@/lib/logging';
import type { MasteringProfile } from '@/lib/services/audio-mastering';

import { apiFetch } from '@/lib/api/apiFetch';
export type MasterAudioStatus = 'idle' | 'processing' | 'completed' | 'failed';

export interface UseMasterAudioInput {
  bookId: string;
  sectionId: string;
  locale: string;
  /** Optional callback fired on terminal status (COMPLETED or ERROR). */
  onCompleted?: (result: { status: 'COMPLETED' | 'ERROR'; jobId: string; error?: string }) => void;
}

export interface UseMasterAudioReturn {
  /** Triggers a new mastering job. Optional `profile` overrides server-side default-by-source. */
  trigger: (profile?: MasteringProfile) => Promise<void>;
  /** Re-runs `trigger()` after clearing prior error. */
  retry: () => Promise<void>;
  status: MasterAudioStatus;
  error: string | null;
  jobId: string | null;
}

/**
 * Hook contract: one instance per Master-Audio button. Multiple instances
 * across different sections/locales operate independently — each
 * subscribes to its own job's realtime channel.
 */
export function useMasterAudio({
  bookId,
  sectionId,
  locale,
  onCompleted,
}: UseMasterAudioInput): UseMasterAudioReturn {
  const [status, setStatus] = useState<MasterAudioStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);

  // Stable callback ref so the realtime effect doesn't tear down whenever
  // a parent re-renders with a new closure.
  const onCompletedRef = useRef(onCompleted);
  useEffect(() => {
    onCompletedRef.current = onCompleted;
  }, [onCompleted]);

  // Keep last profile around so `retry()` reuses it.
  const lastProfileRef = useRef<MasteringProfile | undefined>(undefined);

  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const trigger = useCallback(
    async (profile?: MasteringProfile) => {
      lastProfileRef.current = profile;
      setStatus('processing');
      setError(null);
      setJobId(null);

      try {
        const res = await apiFetch('/api/exports/audio-master/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bookId, sectionId, locale, ...(profile ? { profile } : {}) }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          jobId?: string;
          error?: { message?: string } | string;
        };

        if (!res.ok || !data.jobId) {
          if (!isMounted.current) return;
          const msg =
            typeof data.error === 'string'
              ? data.error
              : data.error?.message ?? `Mastering request failed (HTTP ${res.status})`;
          setStatus('failed');
          setError(msg);
          onCompletedRef.current?.({ status: 'ERROR', jobId: '', error: msg });
          return;
        }

        if (!isMounted.current) return;
        setJobId(data.jobId);
        // Status remains 'processing' — the Realtime channel below will
        // transition to 'completed' or 'failed' when the worker finishes.
      } catch (err) {
        if (!isMounted.current) return;
        const msg = err instanceof Error ? err.message : 'Mastering request failed';
        logger.error('[useMasterAudio] trigger failed', {
          context: 'useMasterAudio',
          metadata: { bookId, sectionId, locale },
          error: msg,
        });
        setStatus('failed');
        setError(msg);
        onCompletedRef.current?.({ status: 'ERROR', jobId: '', error: msg });
      }
    },
    [bookId, sectionId, locale],
  );

  const retry = useCallback(async () => {
    setError(null);
    await trigger(lastProfileRef.current);
  }, [trigger]);

  // ── Realtime subscription + 10s polling fallback ─────────────────────────
  // `sys_jobs_export` is NOT currently in the `supabase_realtime` publication
  // (verified locally, AM03 fix). The existing `useExportSectionAudio`
  // already mirrors this pattern: subscribe AND poll. Realtime stays in
  // place as the cheap path for when replication eventually gets enabled;
  // until then, polling is the reliable signal.
  useEffect(() => {
    if (!jobId || status !== 'processing') return;

    const supabase = createClient();
    let channel: RealtimeChannel | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let pollStartTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const handleTerminal = (
      newStatus: 'COMPLETED' | 'ERROR',
      errorMessage?: string | null,
    ) => {
      if (cancelled || !isMounted.current) return;
      if (newStatus === 'COMPLETED') {
        setStatus('completed');
        onCompletedRef.current?.({ status: 'COMPLETED', jobId });
      } else {
        setStatus('failed');
        setError(errorMessage || 'Mastering failed');
        onCompletedRef.current?.({
          status: 'ERROR',
          jobId,
          error: errorMessage || 'Mastering failed',
        });
      }
    };

    channel = supabase
      .channel(`audio_master_job_${jobId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'sys_jobs_export',
          filter: `id=eq.${jobId}`,
        },
        (payload) => {
          const row = payload.new as { status?: string; error_message?: string | null };
          if (row.status === 'COMPLETED') {
            handleTerminal('COMPLETED');
          } else if (row.status === 'ERROR') {
            handleTerminal('ERROR', row.error_message);
          }
        },
      )
      .subscribe();

    // Polling fallback — every 2s, starting 10s after subscribe.
    pollStartTimer = setTimeout(() => {
      if (cancelled) return;
      pollInterval = setInterval(async () => {
        if (cancelled) return;
        try {
          const res = await apiFetch(`/api/exports/${jobId}`);
          if (!res.ok) return;
          const data = (await res.json()) as { job?: { status?: string; errorMessage?: string | null } };
          const jobStatus = data.job?.status;
          if (jobStatus === 'COMPLETED') {
            handleTerminal('COMPLETED');
          } else if (jobStatus === 'ERROR') {
            handleTerminal('ERROR', data.job?.errorMessage);
          }
        } catch (err) {
          logger.debug('[useMasterAudio] poll error (will retry)', {
            context: 'useMasterAudio',
            metadata: { jobId },
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }, 2000);
    }, 10_000);

    return () => {
      cancelled = true;
      if (pollStartTimer) clearTimeout(pollStartTimer);
      if (pollInterval) clearInterval(pollInterval);
      if (channel) {
        supabase.removeChannel(channel).catch(() => {
          /* non-fatal — page may be unloading */
        });
      }
    };
  }, [jobId, status]);

  return { trigger, retry, status, error, jobId };
}
