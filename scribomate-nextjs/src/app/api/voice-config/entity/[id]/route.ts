/**
 * PUT /api/voice-config/entity/[id]
 *
 * Multi-Voice V2 — Update the voice_config on an entity (typically characters).
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { handleAPIError } from '@/lib/api';
import { entityVoiceConfigSchema } from '@/lib/api/schemas/voice.schema';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: entityId } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const raw = await request.json();
    const parsed = entityVoiceConfigSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid voice_config', issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const { data: entity, error: entityErr } = await supabase
      .from('cnt_entities')
      .select('user_id')
      .eq('id', entityId)
      .single();

    if (entityErr || !entity) {
      return NextResponse.json({ error: 'Entity not found' }, { status: 404 });
    }
    if (entity.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const next = { ...parsed.data, updatedAt: new Date().toISOString() };
    const nextJson = JSON.parse(JSON.stringify(next));
    const { error: updErr } = await supabase
      .from('cnt_entities')
      .update({ voice_config: nextJson })
      .eq('id', entityId);

    if (updErr) {
      logger.error('[voice-config/entity PUT] update failed', {
        context: 'PUT /api/voice-config/entity/[id]',
        metadata: { entityId, error: updErr.message },
      });
      return NextResponse.json({ error: 'Failed to save voice config' }, { status: 500 });
    }

    return NextResponse.json({ success: true, data: next });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'voice-config/entity',
      apiPath: 'PUT /api/voice-config/entity/[id]',
      responseTimeMs: 0,
    });
  }
}
