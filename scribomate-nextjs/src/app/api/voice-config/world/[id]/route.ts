/**
 * PUT /api/voice-config/world/[id]
 *
 * Multi-Voice V2 — Update world-level voice defaults.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { handleAPIError } from '@/lib/api';
import { containerVoiceConfigSchema } from '@/lib/api/schemas/voice.schema';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: worldId } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const raw = await request.json();
    const parsed = containerVoiceConfigSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid voice_config', issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const { data: world, error: worldErr } = await supabase
      .from('cnt_worlds')
      .select('user_id')
      .eq('id', worldId)
      .single();

    if (worldErr || !world) {
      return NextResponse.json({ error: 'World not found' }, { status: 404 });
    }
    if (world.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const next = { ...parsed.data, updatedAt: new Date().toISOString() };
    const nextJson = JSON.parse(JSON.stringify(next));
    const { error: updErr } = await supabase
      .from('cnt_worlds')
      .update({ voice_config: nextJson })
      .eq('id', worldId);

    if (updErr) {
      logger.error('[voice-config/world PUT] update failed', {
        context: 'PUT /api/voice-config/world/[id]',
        metadata: { worldId, error: updErr.message },
      });
      return NextResponse.json({ error: 'Failed to save voice config' }, { status: 500 });
    }

    return NextResponse.json({ success: true, data: next });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'voice-config/world',
      apiPath: 'PUT /api/voice-config/world/[id]',
      responseTimeMs: 0,
    });
  }
}
