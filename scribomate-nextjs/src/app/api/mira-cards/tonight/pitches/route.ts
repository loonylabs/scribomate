/**
 * GET /api/mira-cards/tonight/pitches
 *
 * Returns up to 4 pitches from `mira-cards/pitches.json`, age-filtered by
 * `?age=N`. Sampling mix (Mock S8 spirit):
 *   - 2–3 playable pitches first (sorted to the top by `playable: true`)
 *   - 1–2 locked pitches at the bottom (shows the user what's still possible)
 *   - When one side is empty, the other fills up to 4
 *
 * Each pitch includes:
 *   - `playable: boolean` based on whether the calling user owns all 3
 *     required cards
 *   - `missingCardIds: string[]` for the lock-status display
 *
 * Pitches no longer carry their own hero image — the Tonight UI renders
 * each pitch as a triptych of the three required CARD images instead
 * (cleaner, fully consistent, no per-pitch art-budget). The signed card
 * image URLs come separately from /api/mira-cards/card-images.
 *
 * Cache-Control: no-store (re-rolls on each request).
 */

import { NextResponse, type NextRequest } from 'next/server';
import pitchesData from '@/lib/data/mira-cards/pitches.json';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';

interface PitchEntry {
  id: string;
  ageRange: { min: number; max: number };
  durationMin: number;
  tone: string;
  mood: string;
  requires: { hero: string; setting: string; conflict: string };
  i18n: Record<'de' | 'en', { title: string; blurb: string }>;
}

const POOL = (pitchesData as { pitches: PitchEntry[] }).pitches;
const TOTAL = 4;
const TARGET_PLAYABLE = 3; // upper bound of playable pitches in the mix
const TARGET_LOCKED = 1; // lower bound of locked pitches when both buckets exist

function pickRandom<T>(items: T[], n: number): T[] {
  const copy = [...items];
  const picked: T[] = [];
  for (let i = 0; i < n && copy.length > 0; i++) {
    const idx = Math.floor(Math.random() * copy.length);
    picked.push(copy.splice(idx, 1)[0]!);
  }
  return picked;
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(request.url);
  const ageParam = url.searchParams.get('age');
  const age = ageParam ? Number(ageParam) : null;

  const ageFiltered = age !== null && Number.isFinite(age)
    ? POOL.filter((p) => age >= p.ageRange.min && age <= p.ageRange.max)
    : POOL;

  // Fetch user's owned card ids for lock-status calculation
  const { data: ownedRows, error: ownedError } = await supabase
    .from('user_mira_cards')
    .select('card_id')
    .eq('user_id', user.id);

  if (ownedError) {
    logger.error('[mira-cards/tonight/pitches] Failed to fetch owned cards', {
      context: 'miraTonightPitches',
      error: ownedError.message,
      metadata: { userId: user.id },
    });
    return NextResponse.json({ error: 'Failed to load owned cards' }, { status: 500 });
  }

  const ownedSet = new Set((ownedRows ?? []).map((r) => r.card_id));

  // Split age-filtered pool into playable + locked buckets BEFORE sampling, so
  // we can guarantee a mix of "playable today" + "not yet playable". This
  // matches the S8 mock copy "2 sind heute spielbar — 2 brauchen noch eine Karte"
  // ("2 are playable today — 2 still need a card").
  const playablePool: PitchEntry[] = [];
  const lockedPool: PitchEntry[] = [];
  for (const p of ageFiltered) {
    const allOwned =
      ownedSet.has(p.requires.hero) &&
      ownedSet.has(p.requires.setting) &&
      ownedSet.has(p.requires.conflict);
    (allOwned ? playablePool : lockedPool).push(p);
  }

  // Target mix: up to TARGET_PLAYABLE playable + at least TARGET_LOCKED locked
  // when both buckets have entries. Fall back to filling from whichever bucket
  // has cards when one side is empty/short.
  const haveBoth = playablePool.length > 0 && lockedPool.length > 0;
  const playableQuota = haveBoth
    ? Math.min(TARGET_PLAYABLE, playablePool.length, TOTAL - Math.min(TARGET_LOCKED, lockedPool.length))
    : Math.min(playablePool.length, TOTAL);
  const lockedQuota = TOTAL - playableQuota;

  const playablePicks = pickRandom(playablePool, playableQuota);
  const lockedPicks = pickRandom(lockedPool, lockedQuota);

  // Playable on top, locked underneath (as in the mock).
  const selected = [...playablePicks, ...lockedPicks];

  const pitches = selected.map((p) => {
    const missingCardIds: string[] = [];
    if (!ownedSet.has(p.requires.hero)) missingCardIds.push(p.requires.hero);
    if (!ownedSet.has(p.requires.setting)) missingCardIds.push(p.requires.setting);
    if (!ownedSet.has(p.requires.conflict)) missingCardIds.push(p.requires.conflict);

    return {
      ...p,
      playable: missingCardIds.length === 0,
      missingCardIds,
    };
  });

  return NextResponse.json(
    {
      pitches,
      poolSize: POOL.length,
      filteredSize: ageFiltered.length,
      playablePoolSize: playablePool.length,
      lockedPoolSize: lockedPool.length,
    },
    {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    },
  );
}
