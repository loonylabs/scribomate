/**
 * POST /api/mira-cards/pack/grant-starter
 *
 * Idempotent. Grants the 12 fixed + 3 random starter cards on the user's
 * first Mira visit. Re-call returns `already_granted: true`.
 *
 * Triggered by the Welcome-Sheet button on `/mira-cards` Hub when
 * `state.deckCount === 0` (see MIRA_CARDS.md §7.1).
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';

export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase.rpc('rpc_mira_grant_starter_pack', {
    p_user_id: user.id,
  });

  if (error) {
    logger.error('[mira-cards/pack/grant-starter] RPC error', {
      context: 'miraGrantStarter',
      error: error.message,
      metadata: { userId: user.id },
    });
    return NextResponse.json({ error: 'Failed to grant starter pack' }, { status: 500 });
  }

  return NextResponse.json(data);
}
