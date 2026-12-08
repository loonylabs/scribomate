/**
 * useAdventureExport
 *
 * Drives the Adventure-Card + Detail in the Export Studio:
 *   - reads `book_data.adventures.hooks[]` (output of EXTRACT)
 *   - reads `cnt_adventures` rows for the book (one per hook+build)
 *   - exposes `ensureExtracted()` — lazy-fires EXTRACT on first card-click
 *     if no extract has run yet. Replaces the former pipeline-Phase-4
 *     auto-extract (saved cost when users skip Adventure Mode).
 *   - exposes `buildAdventure(hookId)` which POSTs to
 *     /api/adventure/build/initiate and surfaces live build-progress via
 *     `buildProgress`.
 *
 * Pattern B (consistent with Story-Spark / Whiteboard / Illustrated-Book-Lite):
 * separate `activeBuildPipelineId` state with `usePipelineJob` subscription.
 * The `cnt_adventures` domain-row is only the source-of-truth for END states
 * (ready / failed); live status during build comes from the pipeline-job.
 *
 * Reload-recovery: on mount we look up the most recent sys_jobs_llm row
 * for use_case='adventure-extract-hooks' (extract resume) and scan
 * cnt_adventures for `build_status='building'` rows (build resume).
 *
 * Age-gate: when `targetAgeGroup ∈ {'2-3','4-6'}`, `eligible=false` and
 * the build action is blocked client-side (server enforces too).
 */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import { usePipelineJob } from '@/lib/hooks/jobs/usePipelineJob';
import {
  adventureBuildMapper,
  type AdventureBuildViewModel,
} from '@/lib/services/adventure/adventureBuildMapper';
import {
  adventurePrepMapper,
  type AdventurePrepViewModel,
} from '@/lib/services/adventure/adventurePrepMapper';
import {
  type AdventureHook,
  type BookDataAdventuresField,
  type AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import { deriveAdventureMaturity } from '@/lib/services/adventure/maturity';
import type { AdventureBuildInitiateRequest } from '@/lib/api/schemas/adventure.schemas';

import { apiFetch } from '@/lib/api/apiFetch';
export interface AdventureRowLite {
  id: string;
  hook_id: string;
  build_status: 'pending' | 'building' | 'ready' | 'failed';
  build_job_id: string | null;
  build_error: string | null;
}

export type AdventureAgeEligibility =
  | { eligible: true; ageGroup: AdventureEligibleAgeGroup }
  | { eligible: false; ageGroup: string | null };

export interface UseAdventureExportReturn {
  /** Loading state for initial fetch of book_data + adventures rows. */
  isLoading: boolean;
  /** Age-gate result. Read this before showing the build action. */
  eligibility: AdventureAgeEligibility;
  /** Hooks from book_data.adventures.hooks[] (output of EXTRACT). */
  hooks: AdventureHook[];
  /** `book_data.adventures.isPlayable`. False ⇒ no playable hooks. */
  isPlayable: boolean;
  /** ISO 8601 timestamp when EXTRACT last ran, or null when never. */
  extractedAt: string | null;
  /** True while the Prep pipeline (compress + extract) is in flight. */
  isExtracting: boolean;
  /** Live Prep-pipeline progress (compress + extract phases). */
  prepProgress: AdventurePrepViewModel | null;
  /** `cnt_adventures` rows, keyed by hook_id. */
  adventuresByHook: Record<string, AdventureRowLite>;
  /** True while a buildAdventure call is in flight (any hook). */
  isBuilding: boolean;
  /** hookId of the build currently in flight (or null). */
  activeBuildHookId: string | null;
  /** Live build-progress view-model — null when no build is active. */
  buildProgress: AdventureBuildViewModel | null;
  /**
   * Fire the Prep pipeline (compress + extract) if no extract has run yet.
   * Safe to call multiple times — cache-hits via short-circuit, no-op when
   * already in flight or age-gated.
   */
  ensureExtracted: () => Promise<void>;
  /** Trigger BUILD for a specific hook. Returns the resolved adventureId. */
  buildAdventure: (hookId: string) => Promise<string | null>;
  /** Manual refresh — call after build completes. */
  refresh: () => Promise<void>;
}

export function useAdventureExport({
  bookId,
}: {
  bookId: string;
}): UseAdventureExportReturn {
  const [isLoading, setIsLoading] = useState(true);
  const [isBuilding, setIsBuilding] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [activePrepPipelineId, setActivePrepPipelineId] = useState<string | null>(
    null,
  );
  const [eligibility, setEligibility] = useState<AdventureAgeEligibility>({
    eligible: false,
    ageGroup: null,
  });
  const [hooks, setHooks] = useState<AdventureHook[]>([]);
  const [isPlayable, setIsPlayable] = useState(false);
  const [extractedAt, setExtractedAt] = useState<string | null>(null);
  const [adventuresByHook, setAdventuresByHook] = useState<
    Record<string, AdventureRowLite>
  >({});

  // Pattern-B-State: single active build pipeline at a time (UX enforces
  // this via the global `isBuilding` guard). hookId tells HookCard which
  // card should render the in-flight progress; pipelineId feeds the
  // usePipelineJob subscription below.
  const [activeBuildHookId, setActiveBuildHookId] = useState<string | null>(null);
  const [activeBuildPipelineId, setActiveBuildPipelineId] = useState<string | null>(
    null,
  );

  const buildJob = usePipelineJob<AdventureBuildViewModel>({
    pipelineId: activeBuildPipelineId,
    mapper: adventureBuildMapper,
  });

  const prepJob = usePipelineJob<AdventurePrepViewModel>({
    pipelineId: activePrepPipelineId,
    mapper: adventurePrepMapper,
  });

  const refresh = useCallback(async () => {
    if (!bookId) return;
    const supabase = createClient();

    try {
      // 1. Book → targetAgeGroup + adventures field
      const { data: bookRow, error: bookErr } = await supabase
        .from('cnt_books')
        .select('book_data')
        .eq('id', bookId)
        .maybeSingle();

      if (bookErr) {
        logger.error('[useAdventureExport] book read failed', {
          context: 'useAdventureExport',
          metadata: { bookId, err: bookErr.message },
        });
        return;
      }

      const bookData = (bookRow?.book_data ?? {}) as {
        book?: { targetAgeGroup?: string; bookType?: string };
        adventures?: BookDataAdventuresField;
      };

      const rawAgeGroup = bookData.book?.targetAgeGroup ?? null;
      const maturity = deriveAdventureMaturity({
        bookType: bookData.book?.bookType,
        targetAgeGroup: rawAgeGroup,
      });
      const elig: AdventureAgeEligibility = maturity
        ? { eligible: true, ageGroup: maturity }
        : { eligible: false, ageGroup: rawAgeGroup };
      setEligibility(elig);

      const adv = bookData.adventures;
      setIsPlayable(adv?.isPlayable ?? false);
      setHooks(adv?.hooks ?? []);
      setExtractedAt(adv?.extractedAt ?? null);

      // 2. cnt_adventures rows
      const { data: rows, error: rowsErr } = await supabase
        .from('cnt_adventures')
        .select('id, hook_id, build_status, build_job_id, build_error')
        .eq('book_id', bookId);

      if (rowsErr) {
        logger.error('[useAdventureExport] adventures read failed', {
          context: 'useAdventureExport',
          metadata: { bookId, err: rowsErr.message },
        });
        setAdventuresByHook({});
        return;
      }

      const map: Record<string, AdventureRowLite> = {};
      for (const r of rows ?? []) {
        map[r.hook_id] = r as AdventureRowLite;
      }
      setAdventuresByHook(map);
    } finally {
      setIsLoading(false);
    }
  }, [bookId]);

  useEffect(() => {
    setIsLoading(true);
    void refresh();
  }, [refresh]);

  // ----- Reload-recovery: look up in-flight Prep pipeline on mount -----
  useEffect(() => {
    if (!bookId || isLoading || extractedAt || isExtracting || activePrepPipelineId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const supabase = createClient();
        const { data: lastPipeline } = await supabase
          .from('sys_jobs_pipeline')
          .select('id, status')
          .eq('book_id', bookId)
          .eq('kind', 'adventure-prep')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (cancelled || !lastPipeline) return;

        if (lastPipeline.status === 'pending' || lastPipeline.status === 'running') {
          setIsExtracting(true);
          setActivePrepPipelineId(lastPipeline.id);
        } else if (lastPipeline.status === 'completed' && !extractedAt) {
          // Pipeline finished while client absent — domain write already done.
          await refresh();
        }
      } catch {
        // Best-effort — ignore.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookId, isLoading, extractedAt, isExtracting, activePrepPipelineId, refresh]);

  // When the prep pipeline reaches a terminal state, drop the active state
  // and refresh book_data.adventures (which now contains hooks +
  // compressedSections).
  useEffect(() => {
    if (!activePrepPipelineId) return;
    const status = prepJob.status;
    if (status === 'completed' || status === 'failed') {
      setIsExtracting(false);
      setActivePrepPipelineId(null);
      void refresh();
    }
  }, [activePrepPipelineId, prepJob.status, refresh]);

  // ----- Reload-recovery: re-attach to in-flight BUILD pipeline -----
  // On mount (and on every adventuresByHook refresh), if there is a row
  // with build_status='building' and a build_job_id, hook into that
  // pipeline so the live-progress shows up without requiring a new POST.
  useEffect(() => {
    if (activeBuildPipelineId) return;
    for (const r of Object.values(adventuresByHook)) {
      if (r.build_status === 'building' && r.build_job_id) {
        setActiveBuildHookId(r.hook_id);
        setActiveBuildPipelineId(r.build_job_id);
        return;
      }
    }
  }, [adventuresByHook, activeBuildPipelineId]);

  // When the active build pipeline reaches a terminal state, drop the
  // active-build state and refresh the domain row (which will now reflect
  // ready / failed). The UI flips from Progress to either "Spielen"
  // (success) or the failure card automatically.
  useEffect(() => {
    if (!activeBuildPipelineId) return;
    const status = buildJob.status;
    if (status === 'completed' || status === 'failed') {
      setActiveBuildHookId(null);
      setActiveBuildPipelineId(null);
      void refresh();
    }
  }, [activeBuildPipelineId, buildJob.status, refresh]);

  const ensureExtracted = useCallback(async () => {
    if (!bookId) return;
    if (!eligibility.eligible) return;
    if (extractedAt) return;
    if (isExtracting) return;

    setIsExtracting(true);
    try {
      // Prep pipeline (sys_jobs_pipeline kind='adventure-prep'). Raw fetch
      // because postViaJobPipeline is shaped for LLM-jobs (sys_jobs_llm).
      const res = await apiFetch('/api/adventure/prep/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`Prep initiate failed (${res.status}): ${errBody.slice(0, 200)}`);
      }
      const payload = (await res.json().catch(() => null)) as
        | {
            jobId?: string;
            cached?: boolean;
            data?: { adventures?: BookDataAdventuresField };
          }
        | null;

      if (payload?.cached) {
        // Cache short-circuit: pipeline didn't start. Refresh state from
        // the inlined data + the cnt_adventures rows.
        await refresh();
        return;
      }

      const pipelineId = payload?.jobId;
      if (pipelineId) {
        setActivePrepPipelineId(pipelineId);
        // Don't clear isExtracting here — the pipeline-completion effect
        // does that once the pipeline reaches a terminal state.
        return;
      }
      // Unexpected response shape — refresh defensively.
      await refresh();
    } catch (err) {
      logger.error('[useAdventureExport] ensureExtracted failed', {
        context: 'useAdventureExport',
        metadata: { bookId, err: (err as Error).message },
      });
      setIsExtracting(false);
    }
  }, [bookId, eligibility, extractedAt, isExtracting, refresh]);

  const buildAdventure = useCallback(
    async (hookId: string): Promise<string | null> => {
      if (!eligibility.eligible) {
        logger.warn('[useAdventureExport] build blocked by age-gate', {
          context: 'useAdventureExport',
          metadata: { bookId, ageGroup: eligibility.ageGroup },
        });
        return null;
      }

      setIsBuilding(true);
      try {
        // Adventure-build creates a `sys_jobs_pipeline` row, NOT a
        // `sys_jobs_llm` row. Raw fetch + Pattern-B-subscription via
        // usePipelineJob (above) drives the live progress.
        const body: AdventureBuildInitiateRequest = { bookId, hookId };
        const res = await apiFetch('/api/adventure/build/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          throw new Error(`Build initiate failed (${res.status}): ${errBody.slice(0, 200)}`);
        }
        const payload = (await res.json().catch(() => null)) as
          | { jobId?: string }
          | null;
        const pipelineId = payload?.jobId;
        if (pipelineId) {
          setActiveBuildHookId(hookId);
          setActiveBuildPipelineId(pipelineId);
        }
        await refresh();
        return adventuresByHook[hookId]?.id ?? null;
      } catch (err) {
        logger.error('[useAdventureExport] build failed', {
          context: 'useAdventureExport',
          metadata: { bookId, hookId, err: (err as Error).message },
        });
        await refresh();
        return null;
      } finally {
        setIsBuilding(false);
      }
    },
    [bookId, eligibility, refresh, adventuresByHook],
  );

  return useMemo(
    () => ({
      isLoading,
      eligibility,
      hooks,
      isPlayable,
      extractedAt,
      isExtracting,
      prepProgress: activePrepPipelineId ? prepJob.view : null,
      adventuresByHook,
      isBuilding,
      activeBuildHookId,
      buildProgress: activeBuildPipelineId ? buildJob.view : null,
      ensureExtracted,
      buildAdventure,
      refresh,
    }),
    [
      isLoading,
      eligibility,
      hooks,
      isPlayable,
      extractedAt,
      isExtracting,
      activePrepPipelineId,
      prepJob.view,
      adventuresByHook,
      isBuilding,
      activeBuildHookId,
      activeBuildPipelineId,
      buildJob.view,
      ensureExtracted,
      buildAdventure,
      refresh,
    ],
  );
}
