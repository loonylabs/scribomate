/**
 * PUT /api/voice-config/series/[id]
 *
 * Multi-Voice V2 — Update series-level voice defaults (characterDefaults + narratorDefault).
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
    const { id: seriesId } = await params;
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

    const { data: series, error: seriesErr } = await supabase
      .from('cnt_series')
      .select('user_id')
      .eq('id', seriesId)
      .single();

    if (seriesErr || !series) {
      return NextResponse.json({ error: 'Series not found' }, { status: 404 });
    }
    if (series.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const next = { ...parsed.data, updatedAt: new Date().toISOString() };
    const nextJson = JSON.parse(JSON.stringify(next));
    const { error: updErr } = await supabase
      .from('cnt_series')
      .update({ voice_config: nextJson })
      .eq('id', seriesId);

    if (updErr) {
      logger.error('[voice-config/series PUT] update failed', {
        context: 'PUT /api/voice-config/series/[id]',
        metadata: { seriesId, error: updErr.message },
      });
      return NextResponse.json({ error: 'Failed to save voice config' }, { status: 500 });
    }

    return NextResponse.json({ success: true, data: next });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'voice-config/series',
      apiPath: 'PUT /api/voice-config/series/[id]',
      responseTimeMs: 0,
    });
  }
}
