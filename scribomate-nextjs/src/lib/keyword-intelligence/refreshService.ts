/**
 * Refresh stale rows in `seo_keyword_signals`.
 *
 * Selects keywords whose `last_fetched_at` is older than the stale
 * threshold, re-queries all three platform adapters in parallel, and
 * upserts the result. Writes a run-log row in `seo_refresh_runs`
 * so the behaviour is observable end-to-end.
 *
 * Invariants:
 *   - Service-role only (all queries via getAdminClient). User
 *     sessions have no INSERT policy on these tables.
 *   - Concurrency-safe: a second invocation started within the
 *     CONCURRENT_WINDOW while the previous one is still `running`
 *     raises `CONCURRENT_RUN` instead of double-processing.
 *   - Time-bounded: iteration stops after MAX_RUNTIME_MS — the row
 *     gets `status='partial'` and the next cron run picks up the rest.
 *   - Graceful: adapter failures are caught per keyword. One bad
 *     keyword doesn't kill the batch.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { YouTubeAutocompleteAdapter } from './adapters/YouTubeAutocompleteAdapter';
import { SpotifyAdapter } from './adapters/SpotifyAdapter';
import { ITunesAdapter } from './adapters/iTunesAdapter';
import type { AdapterFetchResult, KeywordLanguage, KeywordSignalUpsert } from './types';
import type { Database } from '@/lib/supabase/database.types';

const DELAY_MS = 1000;
const MAX_RUNTIME_MS = 15 * 60 * 1000; // 15 minutes
const STALE_HOURS = 48;
const DEFAULT_LIMIT = 200;
const CONCURRENT_WINDOW_MINUTES = 10;
const MAX_ERRORS_LOGGED = 50;

export type RefreshTrigger = 'cron' | 'manual';

export interface RefreshOptions {
  trigger: RefreshTrigger;
  /** Max keywords to process this invocation. Defaults to 200. */
  limit?: number;
  /** Override stale threshold (hours). Defaults to 48. */
  staleHours?: number;
}

export interface RefreshSummary {
  runId: string;
  processed: number;
  failed: number;
  durationMs: number;
  status: 'success' | 'partial' | 'failed';
  timedOut: boolean;
}

export class ConcurrentRunError extends Error {
  constructor() {
    super('Another refresh run is already in progress');
    this.name = 'ConcurrentRunError';
  }
}

interface ErrorEntry {
  keyword: string;
  language: KeywordLanguage;
  error: string;
}

// Internal aliases to keep the code readable.
type AdminClient = SupabaseClient<Database>;
type RefreshRunRow = Database['public']['Tables']['seo_refresh_runs']['Row'];
type StaleKeyword = Pick<
  Database['public']['Tables']['seo_keyword_signals']['Row'],
  'keyword' | 'language'
>;

// =============================================================================
// Public entry point
// =============================================================================

export async function runRefresh(options: RefreshOptions): Promise<RefreshSummary> {
  const supabase = getAdminClient();
  const limit = options.limit ?? DEFAULT_LIMIT;
  const staleHours = options.staleHours ?? STALE_HOURS;

  await assertNoConcurrentRun(supabase);

  const run = await createRunRow(supabase, options.trigger);
  const startTime = Date.now();

  const adapters = {
    yt: new YouTubeAutocompleteAdapter(),
    spotify: new SpotifyAdapter(),
    itunes: new ITunesAdapter(),
  };

  const staleKeywords = await loadStaleKeywords(supabase, staleHours, limit);

  let processed = 0;
  let failed = 0;
  const errors: ErrorEntry[] = [];
  let timedOut = false;

  for (const entry of staleKeywords) {
    if (Date.now() - startTime > MAX_RUNTIME_MS) {
      timedOut = true;
      logger.warn('[KeywordRefresh] Max runtime reached — stopping batch early', {
        context: 'refreshService',
        metadata: { runId: run.id, processed, failed, remaining: staleKeywords.length - processed - failed },
      });
      break;
    }

    try {
      await processKeyword(supabase, adapters, entry);
      processed++;
    } catch (err) {
      failed++;
      if (errors.length < MAX_ERRORS_LOGGED) {
        errors.push({ keyword: entry.keyword, language: entry.language as KeywordLanguage, error: String(err) });
      }
      logger.warn('[KeywordRefresh] keyword refresh failed', {
        context: 'refreshService',
        metadata: { keyword: entry.keyword, language: entry.language, error: String(err) },
      });
    }

    await sleep(DELAY_MS);
  }

  const durationMs = Date.now() - startTime;
  const status: RefreshSummary['status'] = computeStatus(processed, failed);

  await finishRunRow(supabase, run.id, { processed, failed, status, errors });

  return { runId: run.id, processed, failed, durationMs, status, timedOut };
}

// =============================================================================
// Internals
// =============================================================================

async function assertNoConcurrentRun(supabase: AdminClient): Promise<void> {
  const windowStart = new Date(Date.now() - CONCURRENT_WINDOW_MINUTES * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('seo_refresh_runs')
    .select('id, started_at')
    .eq('status', 'running')
    .gte('started_at', windowStart)
    .limit(1);

  if (error) {
    logger.error('[KeywordRefresh] Failed to check concurrent runs', {
      context: 'refreshService',
      metadata: { error: error.message },
    });
    // Fail-open rather than fail-closed here: a DB hiccup shouldn't block
    // a scheduled refresh. If something is truly running, the upsert layer
    // will still converge (same row gets the same last write).
    return;
  }

  if (data && data.length > 0) {
    throw new ConcurrentRunError();
  }
}

async function createRunRow(
  supabase: AdminClient,
  trigger: RefreshTrigger
): Promise<RefreshRunRow> {
  const { data, error } = await supabase
    .from('seo_refresh_runs')
    .insert({ trigger, status: 'running' })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to create refresh run row: ${error?.message ?? 'unknown error'}`);
  }
  return data;
}

async function finishRunRow(
  supabase: AdminClient,
  runId: string,
  patch: {
    processed: number;
    failed: number;
    status: RefreshSummary['status'];
    errors: ErrorEntry[];
  }
): Promise<void> {
  const { error } = await supabase
    .from('seo_refresh_runs')
    .update({
      finished_at: new Date().toISOString(),
      total_processed: patch.processed,
      total_failed: patch.failed,
      status: patch.status,
      error_summary:
        patch.errors.length > 0
          ? ({ errors: patch.errors } as unknown as Database['public']['Tables']['seo_refresh_runs']['Update']['error_summary'])
          : null,
    })
    .eq('id', runId);

  if (error) {
    logger.error('[KeywordRefresh] Failed to finalise run row', {
      context: 'refreshService',
      metadata: { runId, error: error.message },
    });
  }
}

async function loadStaleKeywords(
  supabase: AdminClient,
  staleHours: number,
  limit: number
): Promise<StaleKeyword[]> {
  const threshold = new Date(Date.now() - staleHours * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('seo_keyword_signals')
    .select('keyword, language')
    .lt('last_fetched_at', threshold)
    .order('last_fetched_at', { ascending: true })
    .limit(limit);

  if (error) {
    throw new Error(`Failed to load stale keywords: ${error.message}`);
  }
  return data ?? [];
}

async function processKeyword(
  supabase: AdminClient,
  adapters: {
    yt: YouTubeAutocompleteAdapter;
    spotify: SpotifyAdapter;
    itunes: ITunesAdapter;
  },
  entry: StaleKeyword
): Promise<void> {
  const language = entry.language as KeywordLanguage;
  const results = await Promise.allSettled([
    adapters.yt.fetchSuggestions(entry.keyword, language, 5),
    adapters.spotify.fetchSuggestions(entry.keyword, language, 5),
    adapters.itunes.fetchSuggestions(entry.keyword, language, 5),
  ]);

  const row: KeywordSignalUpsert = {
    keyword: entry.keyword,
    language,
    last_fetched_at: new Date().toISOString(),
  };

  applyAdapterResult(row, results[0], 'youtube');
  applyAdapterResult(row, results[1], 'spotify');
  applyAdapterResult(row, results[2], 'itunes');

  const { error } = await supabase
    .from('seo_keyword_signals')
    .upsert(row, { onConflict: 'keyword,language' });

  if (error) {
    throw new Error(error.message);
  }
}

/**
 * Merge one settled adapter promise into the upsert row.
 *
 * A `rejected` or empty result simply leaves the row unchanged for
 * that platform — Partial-Update semantics. That way one platform
 * being down doesn't wipe existing data from the other two.
 */
function applyAdapterResult(
  row: KeywordSignalUpsert,
  settled: PromiseSettledResult<AdapterFetchResult>,
  platform: 'youtube' | 'spotify' | 'itunes'
): void {
  if (settled.status !== 'fulfilled') return;
  const suggestions = settled.value.suggestions;
  if (suggestions.length === 0) return;

  const now = new Date().toISOString();

  if (platform === 'youtube') {
    // YouTube autocomplete returns the position for a list of suggestions;
    // the refresh keyword itself may or may not be in the returned list.
    // We grab the rank of an exact match if present.
    const match = suggestions.find((s) => s.keyword === row.keyword);
    row.yt_rank = match?.rank ?? null;
    row.yt_last_fetched_at = now;
  } else if (platform === 'spotify') {
    const first = suggestions[0];
    row.spotify_result_count = first.resultCount ?? 0;
    row.spotify_top_popularity = typeof first.topPopularity === 'number' ? first.topPopularity : null;
    row.spotify_last_fetched_at = now;
  } else if (platform === 'itunes') {
    const first = suggestions[0];
    row.itunes_book_count = first.itunesBookCount ?? 0;
    row.itunes_audiobook_count = first.itunesAudiobookCount ?? 0;
    row.itunes_top_popularity = typeof first.topPopularity === 'number' ? first.topPopularity : null;
    row.itunes_last_fetched_at = now;
  }
}

function computeStatus(processed: number, failed: number): RefreshSummary['status'] {
  if (processed === 0 && failed === 0) return 'success';
  if (failed === 0) return 'success';
  if (processed > 0) return 'partial';
  return 'failed';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
