/**
 * POST /api/adventure/sessions/[sessionId]/restart
 *
 * Soft-reset a session: wipe state + increment restart_count + flip
 * status back to 'active'. Used by the in-game "Neustart"-Button.
 *
 * RLS enforces user_id = auth.uid() — foreign sessions return 404.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getSessionById,
  getAdventureById,
  restartSession,
} from '@/repositories/adventure.repository';
import { createInitialSessionState } from '@/shared/types/adventure.types';
import { logger } from '@/lib/logging';

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: 'unauthorized' },
      { status: 401 },
    );
  }

  try {
    const session = await getSessionById(sessionId, supabase);
    if (!session || session.user_id !== user.id) {
      return NextResponse.json(
        { success: false, error: 'not-found' },
        { status: 404 },
      );
    }

    const adventure = await getAdventureById(session.adventure_id, supabase);
    if (!adventure?.skeleton) {
      return NextResponse.json(
        { success: false, error: 'adventure-skeleton-missing' },
        { status: 409 },
      );
    }

    const fresh = createInitialSessionState(adventure.skeleton);
    const updated = await restartSession(sessionId, fresh, supabase);

    return NextResponse.json({ success: true, session: updated });
  } catch (err) {
    logger.error('[POST restart] failed', {
      context: 'AdventureRestart',
      metadata: { sessionId, err: (err as Error).message },
    });
    return NextResponse.json(
      { success: false, error: 'internal' },
      { status: 500 },
    );
  }
}
