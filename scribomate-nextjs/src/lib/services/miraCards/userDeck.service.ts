/**
 * Mira Cards — User-Deck Lookup
 *
 * Reads the set of card IDs a user currently owns from `user_mira_cards`.
 * Mirror of the inline query in `src/app/api/mira-cards/state/route.ts`,
 * extracted so both the state route and the /initiate-routes (Lore-Injection)
 * share the same one-line contract.
 */

import { logger } from '@/lib/logging';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

/**
 * Returns the Set of card IDs the user currently owns.
 *
 * Returns an empty Set on DB error (logged) so callers can fall back to
 * "no owned cards known" gracefully — Lore-Injection only depends on the
 * "not-owned" filter, so an empty Set widens the candidate pool, not breaks
 * the route.
 */
export async function getOwnedCardIds(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('user_mira_cards')
    .select('card_id')
    .eq('user_id', userId);

  if (error) {
    logger.warn('[userDeck] Failed to load owned card ids; treating as empty', {
      context: 'userDeck',
      error: error.message,
      metadata: { userId },
    });
    return new Set();
  }

  return new Set((data ?? []).map((r) => r.card_id));
}
