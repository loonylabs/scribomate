'use client';

/**
 * useActivePipelineForBook — resolves whether a book currently has an
 * in-flight Whiteboard-Lite pipeline (`kind = 'whiteboard-full'`), used by
 * any surface that wants to attach a live progress view without already
 * holding a pipelineId (dashboard hero, reader, …).
 *
 * Generalises the lookup that `useMiraPipelineResume` used to do Mira-locally
 * (that hook now delegates here). Returns only `pending`/`running` pipelines —
 * a `completed`/`failed` row yields `null` so callers fall back to their
 * normal state.
 */

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';

export interface UseActivePipelineForBookResult {
  /** Pipeline id when an in-flight (pending|running) pipeline exists, else null. */
  activePipelineId: string | null;
  /** True once the lookup has resolved — gate UI on this to avoid flashes. */
  hasResolved: boolean;
}

export function useActivePipelineForBook(
  bookId: string | null | undefined,
): UseActivePipelineForBookResult {
  const [activePipelineId, setActivePipelineId] = useState<string | null>(null);
  const [hasResolved, setHasResolved] = useState(false);

  useEffect(() => {
    if (!bookId) {
      setActivePipelineId(null);
      setHasResolved(true);
      return;
    }
    let cancelled = false;
    setHasResolved(false);
    setActivePipelineId(null);

    (async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('sys_jobs_pipeline')
          .select('id, status, created_at')
          .eq('book_id', bookId)
          .eq('kind', 'whiteboard-full')
          .order('created_at', { ascending: false })
          .limit(1);
        if (cancelled) return;
        if (error) {
          logger.warn('[useActivePipelineForBook] lookup failed', {
            context: 'useActivePipelineForBook',
            error: error.message,
            metadata: { bookId },
          });
        } else {
          const row = data?.[0];
          if (row && (row.status === 'pending' || row.status === 'running')) {
            setActivePipelineId(row.id);
          }
        }
      } catch (err) {
        if (!cancelled) {
          logger.warn('[useActivePipelineForBook] lookup threw', {
            context: 'useActivePipelineForBook',
            error: String(err),
            metadata: { bookId },
          });
        }
      } finally {
        if (!cancelled) setHasResolved(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bookId]);

  return { activePipelineId, hasResolved };
}
