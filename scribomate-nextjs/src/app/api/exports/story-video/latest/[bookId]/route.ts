/**
 * GET /api/exports/story-video/latest/{bookId}?language={locale}
 *
 * Returns the most recent COMPLETED story-video export for a book.
 * Used by useExportStoryVideo to recover state after page reload when
 * the polling session was interrupted before the job finished.
 *
 * Query params:
 *   language (optional) — filter by export language (e.g. "de", "en").
 *                         Omit for native-language exports.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { errors } from '@/lib/api';
import { buildDownloadUrl } from '@/lib/services/exports/buildDownloadUrl';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> },
) {
  const { bookId } = await params;
  const language = request.nextUrl.searchParams.get('language') ?? undefined;

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return errors.unauthorized();

  let query = supabase
    .from('sys_jobs_export')
    .select('id, file_size_bytes, metadata')
    .eq('user_id', user.id)
    .eq('book_id', bookId)
    .eq('export_type', 'story-video')
    .eq('status', 'COMPLETED')
    .order('created_at', { ascending: false })
    .limit(1);

  if (language) {
    query = query.filter('metadata->storyVideo->>language', 'eq', language);
  }

  const { data, error } = await query.single();

  if (error || !data) {
    return NextResponse.json({ jobId: null }, { status: 200 });
  }

  const downloadUrl = buildDownloadUrl({ metadata: data.metadata });

  return NextResponse.json({
    jobId: data.id,
    downloadUrl,
    fileSizeBytes: data.file_size_bytes,
    language: (data.metadata as any)?.storyVideo?.language ?? null,
  });
}
