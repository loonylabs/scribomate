/**
 * GET /api/mira-cards/state
 *
 * Aggregated hub-state for `/mira-cards` and the dashboard "Tagesbrief"
 * (daily letter) snippet. Single endpoint to fetch:
 *   - Magic Dust balance
 *   - Last kid name + age (Inline-Chip defaults)
 *   - User's owned card_ids + upgrade levels (for lock-status calc client-side)
 *   - Whether today's pack is still waiting (using user-locale timezone)
 *   - First-visit flag (deckCount === 0 → show Welcome-Sheet)
 *
 * Authoritative — no client-side computation derived from individual queries.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import pitchesData from '@/lib/data/mira-cards/pitches.json';

interface PitchRequires { hero: string; setting: string; conflict: string }
interface PitchEntry { id: string; requires: PitchRequires }

const PITCH_POOL: PitchEntry[] = (pitchesData as { pitches: PitchEntry[] }).pitches;

function countPlayablePitches(ownedSet: Set<string>): number {
  return PITCH_POOL.filter(
    (p) =>
      ownedSet.has(p.requires.hero) &&
      ownedSet.has(p.requires.setting) &&
      ownedSet.has(p.requires.conflict),
  ).length;
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { data: profile, error: profileError } = await supabase
      .from('user_profiles')
      .select('mira_dust, last_kid_name, last_kid_age, timezone')
      .eq('id', user.id)
      .single();

    if (profileError) throw profileError;

    const { data: cards, error: cardsError } = await supabase
      .from('user_mira_cards')
      .select('card_id, upgrade_level, acquired_at')
      .eq('user_id', user.id);

    if (cardsError) throw cardsError;

    // Pack-waiting check: compare last opened_at::date (in user tz) with today's date (same tz)
    const tz = profile?.timezone ?? 'Europe/Berlin';
    const { data: lastPack } = await supabase
      .from('user_mira_pack_history')
      .select('opened_at, card_count, card_ids')
      .eq('user_id', user.id)
      .order('opened_at', { ascending: false })
      .limit(1);

    let packWaitingToday = true;
    let packOpenedToday = false;
    let packOpenedAt: string | null = null;
    let packOpenedCardCount = 0;
    let packOpenedCardIds: string[] = [];
    if (lastPack && lastPack.length > 0) {
      const last = lastPack[0]!;
      const lastOpenedDate = new Date(last.opened_at).toLocaleDateString('en-CA', { timeZone: tz });
      const todayDate = new Date().toLocaleDateString('en-CA', { timeZone: tz });
      const openedToday = lastOpenedDate === todayDate;
      packWaitingToday = !openedToday;
      packOpenedToday = openedToday;
      if (openedToday) {
        packOpenedAt = last.opened_at;
        packOpenedCardCount = last.card_count;
        packOpenedCardIds = (last.card_ids ?? []) as string[];
      }
    }

    // Dust duplicate count — how many duplicates the user has converted into dust in total
    const { count: dustDuplicateCountRaw } = await supabase
      .from('user_mira_dust_log')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('reason', 'duplicate');
    const dustDuplicateCount = dustDuplicateCountRaw ?? 0;

    // Tonight playable counts — computed against the pitch pool
    const allOwnedIds = (cards ?? []).map((c) => c.card_id);
    const ownedSet = new Set(allOwnedIds);
    const tonightPlayableCount = countPlayablePitches(ownedSet);
    let tonightNewlyPlayableToday = 0;
    if (packOpenedToday && packOpenedCardIds.length > 0) {
      const todaySet = new Set(packOpenedCardIds);
      const preOpenSet = new Set(allOwnedIds.filter((id) => !todaySet.has(id)));
      const preOpenPlayable = countPlayablePitches(preOpenSet);
      tonightNewlyPlayableToday = Math.max(0, tonightPlayableCount - preOpenPlayable);
    }

    return NextResponse.json({
      miraDust: profile?.mira_dust ?? 0,
      kidName: profile?.last_kid_name ?? null,
      kidAge: profile?.last_kid_age ?? null,
      timezone: tz,
      deck: (cards ?? []).map((c) => ({
        cardId: c.card_id,
        upgradeLevel: c.upgrade_level,
        acquiredAt: c.acquired_at,
      })),
      deckCount: cards?.length ?? 0,
      packWaitingToday,
      packOpenedToday,
      packOpenedAt,
      packOpenedCardCount,
      packOpenedCardIds,
      dustDuplicateCount,
      tonightPlayableCount,
      tonightNewlyPlayableToday,
      isFirstVisit: (cards?.length ?? 0) === 0,
    });
  } catch (err) {
    logger.error('[mira-cards/state] Failed to load state', {
      context: 'miraState',
      error: err instanceof Error ? err.message : String(err),
      metadata: { userId: user.id },
    });
    return NextResponse.json({ error: 'Failed to load state' }, { status: 500 });
  }
}
