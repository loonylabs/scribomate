'use client';

/**
 * useStoryReaderData
 *
 * Loads the data behind the StoryReader's DB-surface (Story Spark `/read`
 * page). Three phases:
 *
 *   - `loading`           — initial Supabase fetch + resume lookup in flight
 *   - `pipeline-running`  — a Story Spark pipeline for this book is still
 *                           pending/running, the page should render
 *                           `<SparkPipelineProgress />` instead of an empty
 *                           reader. We additionally subscribe via Realtime
 *                           and re-fetch when the pipeline flips to
 *                           `completed`.
 *   - `ready`             — `viewModel` is populated, render the reader
 *   - `error`             — load failed, show error UI
 *
 * Whiteboard does NOT use this hook — it has its in-memory data already
 * and normalizes via `normalizeWhiteboardStory`.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import { useMiraPipelineResume as useSparkPipelineResume } from '@/lib/hooks/mira/useMiraPipelineResume';
import type { StoryReaderViewModel, StoryReaderMode } from './StoryReader.types';

export type StoryReaderDataState =
  | { phase: 'loading' }
  | { phase: 'pipeline-running'; pipelineId: string }
  | { phase: 'ready'; viewModel: StoryReaderViewModel; bookMeta: Record<string, unknown> | null }
  | { phase: 'error'; error: string };

interface SectionRow {
  id: string;
  section_order: number;
  name: string;
  selected_draft: { content?: string } | null;
  rewrite: { content?: string } | null;
}

interface BookRow {
  id: string;
  title: string | null;
  book_data: Record<string, unknown> | null;
}

interface SparkSeed {
  derivedPitch?: string;
  mode?: 'classic' | 'tonight' | 'cards' | 'builder';
}

function pickContent(row: SectionRow): string {
  return row.rewrite?.content ?? row.selected_draft?.content ?? '';
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function buildViewModelFromRows(book: BookRow, sectionRows: SectionRow[]): StoryReaderViewModel {
  // Mira books persist `miraSeed` (after the Story Spark → Mira rename), legacy
  // Story-Spark books persist `sparkSeed`. Same shape (derivedPitch + mode),
  // different key. Prefer miraSeed when present.
  //
  // NOTE: `derivedPitch` is deliberately NOT surfaced as `viewModel.pitch`.
  // It is the full multi-block "Erzähl-Auftrag" (narration brief) generation prompt
  // (buildSeed.ts), not a one-sentence display pitch — rendering it dumped
  // the raw seed under the title. Only `mode` is read here.
  const meta = (book.book_data as Record<string, unknown> | null)?.book as
    | { sparkSeed?: SparkSeed; miraSeed?: SparkSeed }
    | undefined;
  const sparkSeed = meta?.miraSeed ?? meta?.sparkSeed;

  const sections = sectionRows
    .slice()
    .sort((a, b) => a.section_order - b.section_order)
    .map((row, idx) => {
      const content = pickContent(row);
      return {
        id: row.id,
        order: idx,
        name: row.name,
        content,
        wordCount: countWords(content),
      };
    });

  return {
    bookId: book.id,
    title: book.title ?? '',
    mode: sparkSeed?.mode as StoryReaderMode | undefined,
    sections,
  };
}

export interface UseStoryReaderDataResult {
  state: StoryReaderDataState;
  /** Manually re-trigger the load (e.g. after retry). */
  reload: () => void;
}

export function useStoryReaderData(bookId: string | null): UseStoryReaderDataResult {
  const [state, setState] = useState<StoryReaderDataState>({ phase: 'loading' });
  const [reloadTick, setReloadTick] = useState(0);

  const { resumedPipelineId, hasResolved: hasResolvedResume } = useSparkPipelineResume(bookId);

  const reload = useCallback(() => setReloadTick((t) => t + 1), []);

  // Main data-load effect. Re-runs when bookId, resume-state, or reloadTick changes.
  useEffect(() => {
    if (!bookId) {
      setState({ phase: 'error', error: 'no-book' });
      return;
    }
    if (!hasResolvedResume) {
      setState({ phase: 'loading' });
      return;
    }
    if (resumedPipelineId) {
      setState({ phase: 'pipeline-running', pipelineId: resumedPipelineId });
      return;
    }

    let cancelled = false;
    setState({ phase: 'loading' });

    (async () => {
      try {
        const supabase = createClient();
        const [bookRes, sectionsRes] = await Promise.all([
          supabase.from('cnt_books').select('id, title, book_data').eq('id', bookId).single(),
          supabase
            .from('cnt_book_sections')
            .select('id, section_order, name, selected_draft, rewrite')
            .eq('book_id', bookId)
            .order('section_order', { ascending: true }),
        ]);

        if (cancelled) return;
        if (bookRes.error) throw bookRes.error;
        if (sectionsRes.error) throw sectionsRes.error;

        const bookRow = bookRes.data as BookRow;
        const viewModel = buildViewModelFromRows(
          bookRow,
          (sectionsRes.data ?? []) as SectionRow[],
        );
        const bookMeta = ((bookRow.book_data as Record<string, unknown> | null)?.book ?? null) as
          | Record<string, unknown>
          | null;

        setState({ phase: 'ready', viewModel, bookMeta });
      } catch (err) {
        if (cancelled) return;
        // Supabase PostgrestError objects stringify to "[object Object]".
        // Extract .message (or .error_description / .hint as fallbacks)
        // so the user sees the actual reason instead of "[object Object]".
        const extractMessage = (e: unknown): string => {
          if (e instanceof Error) return e.message;
          if (e && typeof e === 'object') {
            const obj = e as { message?: unknown; error_description?: unknown; hint?: unknown };
            if (typeof obj.message === 'string') return obj.message;
            if (typeof obj.error_description === 'string') return obj.error_description;
            if (typeof obj.hint === 'string') return obj.hint;
          }
          return String(e);
        };
        const message = extractMessage(err);
        logger.error('[useStoryReaderData] load failed', {
          context: 'useStoryReaderData',
          error: message,
          metadata: { bookId },
        });
        setState({ phase: 'error', error: message });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bookId, hasResolvedResume, resumedPipelineId, reloadTick]);

  // Realtime: when in `pipeline-running`, subscribe to the pipeline row.
  // On status flip to `completed`, trigger a reload to fetch the now-ready
  // sections. On `failed`, surface as error (rare — SparkPipelineProgress
  // shows the user-facing failure UI first, but we still want to leave the
  // running phase so the user can recover).
  const subscribedPipelineRef = useRef<string | null>(null);
  useEffect(() => {
    if (state.phase !== 'pipeline-running') {
      subscribedPipelineRef.current = null;
      return;
    }
    const pipelineId = state.pipelineId;
    if (subscribedPipelineRef.current === pipelineId) return;
    subscribedPipelineRef.current = pipelineId;

    const supabase = createClient();
    const channel = supabase
      .channel(`story-reader-pipeline-${pipelineId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'sys_jobs_pipeline',
          filter: `id=eq.${pipelineId}`,
        },
        (payload) => {
          const next = payload.new as { status?: string } | null;
          if (!next?.status) return;
          if (next.status === 'completed' || next.status === 'failed') {
            reload();
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [state, reload]);

  return { state, reload };
}
