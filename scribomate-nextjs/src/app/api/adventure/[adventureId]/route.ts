/**
 * GET /api/adventure/[adventureId]
 *
 * Returns the AdventureRow incl. its skeleton (when build_status='ready').
 * Used by:
 *   - AdventureDetail page (build status polling fallback)
 *   - Adventure in-game page (loads skeleton at mount)
 *
 * RLS enforces book.user_id = auth.uid() — anonymous + foreign users get 404.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdventureById } from '@/repositories/adventure.repository';
import { logger } from '@/lib/logging';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ adventureId: string }> },
) {
  const { adventureId } = await params;

  if (!adventureId) {
    return NextResponse.json(
      { success: false, error: 'missing-id' },
      { status: 400 },
    );
  }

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
    const adventure = await getAdventureById(adventureId, supabase);
    if (!adventure) {
      return NextResponse.json(
        { success: false, error: 'not-found' },
        { status: 404 },
      );
    }
    return NextResponse.json({ success: true, adventure });
  } catch (err) {
    logger.error('[GET /api/adventure/:id] failed', {
      context: 'AdventureGet',
      metadata: { adventureId, err: (err as Error).message },
    });
    return NextResponse.json(
      { success: false, error: 'internal' },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/adventure/[adventureId]
 *
 * Removes the adventure record. Used by the Re-Build flow in
 * AdventureDetail: before triggering a fresh build for the same hook the
 * client deletes the existing record so the orchestrator doesn't end up
 * with two adventures per (book, hook) pair.
 *
 * Cascade: `user_adventure_sessions.adventure_id` has ON DELETE CASCADE so
 * all sessions of the deleted adventure are removed automatically.
 *
 * Owner check: we fetch the row via RLS-aware repo first; the
 * `cnt_adventures` RLS policy is strict (owner-only, no `is_public`
 * fallback), so getAdventureById returning null is sufficient as 404.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ adventureId: string }> },
) {
  const { adventureId } = await params;

  if (!adventureId) {
    return NextResponse.json(
      { success: false, error: 'missing-id' },
      { status: 400 },
    );
  }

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
    const adventure = await getAdventureById(adventureId, supabase);
    if (!adventure) {
      return NextResponse.json(
        { success: false, error: 'not-found' },
        { status: 404 },
      );
    }
    const { error } = await supabase
      .from('cnt_adventures')
      .delete()
      .eq('id', adventureId);
    if (error) {
      throw new Error(error.message);
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    logger.error('[DELETE /api/adventure/:id] failed', {
      context: 'AdventureDelete',
      metadata: { adventureId, err: (err as Error).message },
    });
    return NextResponse.json(
      { success: false, error: 'internal' },
      { status: 500 },
    );
  }
}
