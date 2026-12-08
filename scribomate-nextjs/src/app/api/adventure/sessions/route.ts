/**
 * POST /api/adventure/sessions
 *
 * Get-or-create a game session for (current user, adventure).
 *
 * Body: { adventureId }
 *
 * Returns: { session: AdventureSessionRow, adventure: AdventureRow }
 *
 * One session per (user, adventure). Restart is a soft-reset on the same row
 * (see /api/adventure/sessions/[sessionId]/restart).
 *
 * Age-gate: enforced indirectly — adventure is only buildable on
 * Adventure-eligible books (targetAgeGroup ≥ 7-8). If a session is
 * requested for an ineligible book, the build_status will be 'pending'
 * (no skeleton), and we still allow the session row but with empty state.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import {
  getAdventureById,
  getOrCreateSession,
} from '@/repositories/adventure.repository';
import { createInitialSessionState } from '@/shared/types/adventure.types';
import { logger } from '@/lib/logging';

const requestSchema = z.object({
  adventureId: z.string().uuid(),
});

export async function POST(request: NextRequest) {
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

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'invalid-body', details: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const adventure = await getAdventureById(parsed.data.adventureId, supabase);
    if (!adventure) {
      return NextResponse.json(
        { success: false, error: 'adventure-not-found' },
        { status: 404 },
      );
    }
    if (adventure.build_status !== 'ready' || !adventure.skeleton) {
      return NextResponse.json(
        {
          success: false,
          error: 'adventure-not-ready',
          buildStatus: adventure.build_status,
          buildError: adventure.build_error,
        },
        { status: 409 },
      );
    }

    const initialState = createInitialSessionState(adventure.skeleton);
    const session = await getOrCreateSession(
      adventure.id,
      user.id,
      initialState,
      supabase,
    );

    // Surface the parent book's bookType to the client so the music hook can
    // pick the right age-bucket track. JSONB-read; null is fine — the resolver
    // defaults to 'adult'.
    const { data: bookRow } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', adventure.book_id)
      .maybeSingle();
    const bookData = (bookRow?.book_data ?? null) as
      | { book?: { bookType?: string | null } }
      | null;
    const bookType = bookData?.book?.bookType ?? null;

    return NextResponse.json({ success: true, session, adventure, bookType });
  } catch (err) {
    logger.error('[POST /api/adventure/sessions] failed', {
      context: 'AdventureSessions',
      metadata: { err: (err as Error).message },
    });
    return NextResponse.json(
      { success: false, error: 'internal' },
      { status: 500 },
    );
  }
}
