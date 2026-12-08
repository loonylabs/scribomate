/**
 * POST /api/mira-cards/pack/open
 *
 * Opens the daily pack. Server-side idempotency: second call same day
 * returns `success: false, error_code: 'already_opened_today'`.
 *
 * Returns drawn cards + dust deltas + wonder-day flag. UI is responsible
 * for the reveal animation.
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

  const { data, error } = await supabase.rpc('rpc_mira_open_daily_pack', {
    p_user_id: user.id,
  });

  if (error) {
    logger.error('[mira-cards/pack/open] RPC error', {
      context: 'miraPackOpen',
      error: error.message,
      metadata: { userId: user.id },
    });
    return NextResponse.json({ error: 'Failed to open pack' }, { status: 500 });
  }

  // Note: the RPC encodes business outcomes (already_opened_today) in the
  // success/error_code fields of the returned JSON. We pass it through;
  // the client maps `error_code === 'already_opened_today'` to its UI state.
  return NextResponse.json(data);
}
