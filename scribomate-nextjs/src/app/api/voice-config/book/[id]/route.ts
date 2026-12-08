/**
 * PUT /api/voice-config/book/[id]
 *
 * Multi-Voice V2 — Update the narrator + ad-hoc speakers registry on a book.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { handleAPIError } from '@/lib/api';
import { bookVoiceConfigSchema } from '@/lib/api/schemas/voice.schema';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: bookId } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const raw = await request.json();
    const parsed = bookVoiceConfigSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid voice_config', issues: parsed.error.issues },
        { status: 400 },
      );
    }

    // Ownership check
    const { data: book, error: bookErr } = await supabase
      .from('cnt_books')
      .select('user_id')
      .eq('id', bookId)
      .single();

    if (bookErr || !book) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }
    if (book.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const next = { ...parsed.data, updatedAt: new Date().toISOString() };
    const nextJson = JSON.parse(JSON.stringify(next));
    const { error: updErr } = await supabase
      .from('cnt_books')
      .update({ voice_config: nextJson })
      .eq('id', bookId);

    if (updErr) {
      logger.error('[voice-config/book PUT] update failed', {
        context: 'PUT /api/voice-config/book/[id]',
        metadata: { bookId, error: updErr.message },
      });
      return NextResponse.json({ error: 'Failed to save voice config' }, { status: 500 });
    }

    return NextResponse.json({ success: true, data: next });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'voice-config/book',
      apiPath: 'PUT /api/voice-config/book/[id]',
      responseTimeMs: 0,
    });
  }
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: bookId } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { data, error } = await supabase
      .from('cnt_books')
      .select('user_id, voice_config')
      .eq('id', bookId)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }
    if (data.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.json({ success: true, data: data.voice_config ?? null });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'voice-config/book',
      apiPath: 'GET /api/voice-config/book/[id]',
      responseTimeMs: 0,
    });
  }
}
