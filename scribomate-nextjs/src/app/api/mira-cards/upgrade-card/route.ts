/**
 * POST /api/mira-cards/upgrade-card
 *
 * Atomically deducts Magic Dust and ORs the upgrade flag into the user's
 * card's `upgrade_level` bitmask. Each flag (Gold=1, Holo=2, Living=4) is
 * bought independently — no required ordering.
 *
 * Request: `{ cardId, upgradeFlag: 1 | 2 | 4 }`
 * Response: RPC result (`success` + optional `error_code`).
 */

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { upgradeCardRequestSchema } from '@/lib/api/schemas/miraCards.schemas';
import { logger } from '@/lib/logging';

export async function POST(request: NextRequest) {
  let body: { cardId: string; upgradeFlag: 1 | 2 | 4 };
  try {
    body = upgradeCardRequestSchema.parse(await request.json()) as typeof body;
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: 'Invalid request', issues: err.issues }, { status: 400 });
    }
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase.rpc('rpc_mira_upgrade_card', {
    p_user_id: user.id,
    p_card_id: body.cardId,
    p_upgrade_flag: body.upgradeFlag,
  });

  if (error) {
    logger.error('[mira-cards/upgrade-card] RPC error', {
      context: 'miraUpgradeCard',
      error: error.message,
      metadata: { userId: user.id, cardId: body.cardId, upgradeFlag: body.upgradeFlag },
    });
    return NextResponse.json({ error: 'Failed to upgrade card' }, { status: 500 });
  }

  return NextResponse.json(data);
}
