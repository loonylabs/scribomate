/**
 * Seed `seo_keyword_signals` with a curated list of keywords.
 *
 * Reads `scripts/data/seed-keywords.json` (DE + EN grouped by genre),
 * calls all three adapters in parallel per keyword, and upserts the
 * merged result into Supabase via the service role.
 *
 * Idempotent: rows with `last_fetched_at` younger than SKIP_DAYS are
 * skipped. Safe to re-run whenever the JSON is extended.
 *
 * Usage (local):
 *   npm run seed:keywords
 *
 * Env vars required in `.env.local`:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   SPOTIFY_CLIENT_ID         (optional — if missing, Spotify is skipped)
 *   SPOTIFY_CLIENT_SECRET     (optional)
 *
 * Tuning:
 *   DELAY_MS=500       time between keywords (rate-limit safety)
 *   SKIP_DAYS=7        skip rows fetched within the last N days
 *   DRY_RUN=true       parse + log without DB writes
 *   LIMIT=50           cap total keywords processed (for quick smoke tests)
 */

import fs from 'fs';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { YouTubeAutocompleteAdapter } from '../src/lib/keyword-intelligence/adapters/YouTubeAutocompleteAdapter';
import { SpotifyAdapter } from '../src/lib/keyword-intelligence/adapters/SpotifyAdapter';
import { ITunesAdapter } from '../src/lib/keyword-intelligence/adapters/iTunesAdapter';
import type { KeywordSignalUpsert, KeywordLanguage } from '../src/lib/keyword-intelligence/types';

type SeedFile = Record<'de' | 'en', Record<string, string[]>> & { _comment?: string };

interface SeedEntry {
  keyword: string;
  language: KeywordLanguage;
  category: string;
}

interface CliOptions {
  delayMs: number;
  skipDays: number;
  dryRun: boolean;
  limit: number | null;
}

function parseCli(): CliOptions {
  return {
    delayMs: Number(process.env.DELAY_MS ?? 500),
    skipDays: Number(process.env.SKIP_DAYS ?? 7),
    dryRun: process.env.DRY_RUN === 'true',
    limit: process.env.LIMIT ? Number(process.env.LIMIT) : null,
  };
}

async function loadEnv(): Promise<void> {
  const { config } = await import('dotenv');
  config({ path: '.env.local' });
}

function loadSeedData(): SeedEntry[] {
  const filePath = path.join(__dirname, 'data', 'seed-keywords.json');
  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsed = JSON.parse(raw) as SeedFile;

  const entries: SeedEntry[] = [];
  for (const lang of ['de', 'en'] as const) {
    const langData = parsed[lang];
    if (!langData) continue;
    for (const [category, keywords] of Object.entries(langData)) {
      if (category.startsWith('_')) continue; // skip metadata keys
      for (const keyword of keywords) {
        entries.push({
          keyword: keyword.toLowerCase().trim(),
          language: lang,
          category,
        });
      }
    }
  }
  return entries;
}

async function shouldSkip(
  supabase: SupabaseClient,
  entry: SeedEntry,
  skipDays: number
): Promise<boolean> {
  const { data } = await supabase
    .from('seo_keyword_signals')
    .select('last_fetched_at')
    .eq('keyword', entry.keyword)
    .eq('language', entry.language)
    .maybeSingle();
  if (!data) return false;
  const ageMs = Date.now() - new Date(data.last_fetched_at).getTime();
  return ageMs < skipDays * 24 * 60 * 60 * 1000;
}

async function processKeyword(
  supabase: SupabaseClient,
  entry: SeedEntry,
  adapters: {
    yt: YouTubeAutocompleteAdapter;
    spotify: SpotifyAdapter;
    itunes: ITunesAdapter;
  },
  dryRun: boolean
): Promise<'ok' | 'failed'> {
  const [ytRes, spotifyRes, itunesRes] = await Promise.allSettled([
    adapters.yt.fetchSuggestions(entry.keyword, entry.language, 5),
    adapters.spotify.fetchSuggestions(entry.keyword, entry.language, 5),
    adapters.itunes.fetchSuggestions(entry.keyword, entry.language, 5),
  ]);

  const now = new Date().toISOString();
  const row: KeywordSignalUpsert = {
    keyword: entry.keyword,
    language: entry.language,
    genre_tags: [entry.category],
    last_fetched_at: now,
  };

  // YouTube rank is position where the seed keyword appears in the
  // autocomplete result. For exact matches it's usually 1; otherwise we
  // skip rank entirely (the keyword simply isn't in that autocomplete set).
  if (ytRes.status === 'fulfilled') {
    const match = ytRes.value.suggestions.find((s) => s.keyword === entry.keyword);
    if (match?.rank !== undefined) {
      row.yt_rank = match.rank;
      row.yt_last_fetched_at = now;
    }
  }

  if (spotifyRes.status === 'fulfilled' && spotifyRes.value.suggestions.length > 0) {
    const s = spotifyRes.value.suggestions[0];
    row.spotify_result_count = s.resultCount ?? 0;
    if (typeof s.topPopularity === 'number') row.spotify_top_popularity = s.topPopularity;
    row.spotify_last_fetched_at = now;
  }

  if (itunesRes.status === 'fulfilled' && itunesRes.value.suggestions.length > 0) {
    const s = itunesRes.value.suggestions[0];
    row.itunes_book_count = s.itunesBookCount ?? 0;
    row.itunes_audiobook_count = s.itunesAudiobookCount ?? 0;
    if (typeof s.topPopularity === 'number') row.itunes_top_popularity = s.topPopularity;
    row.itunes_last_fetched_at = now;
  }

  if (dryRun) {
    console.log('[dry-run]', JSON.stringify(row));
    return 'ok';
  }

  const { error } = await supabase
    .from('seo_keyword_signals')
    .upsert(row, { onConflict: 'keyword,language' });

  if (error) {
    console.error(`[fail] ${entry.language}/${entry.keyword}: ${error.message}`);
    return 'failed';
  }
  return 'ok';
}

async function main(): Promise<void> {
  await loadEnv();
  const opts = parseCli();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local');
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const adapters = {
    yt: new YouTubeAutocompleteAdapter(),
    spotify: new SpotifyAdapter(),
    itunes: new ITunesAdapter(),
  };

  const entries = loadSeedData();
  const workload = opts.limit ? entries.slice(0, opts.limit) : entries;

  console.log(`Seeding ${workload.length} keywords (delay ${opts.delayMs}ms, skip<${opts.skipDays}d)${opts.dryRun ? ' [DRY RUN]' : ''}`);

  let processed = 0;
  let skipped = 0;
  let failed = 0;

  for (const entry of workload) {
    if (!opts.dryRun && (await shouldSkip(supabase, entry, opts.skipDays))) {
      skipped++;
    } else {
      const result = await processKeyword(supabase, entry, adapters, opts.dryRun);
      if (result === 'failed') failed++;
      else processed++;
    }

    const total = processed + skipped + failed;
    if (total % 25 === 0) {
      console.log(`  ${total}/${workload.length}  processed=${processed}  skipped=${skipped}  failed=${failed}`);
    }

    await new Promise((r) => setTimeout(r, opts.delayMs));
  }

  console.log('Done.');
  console.log(`  processed: ${processed}`);
  console.log(`  skipped:   ${skipped}`);
  console.log(`  failed:    ${failed}`);
  console.log(`  total:     ${workload.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
