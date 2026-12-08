/**
 * GET/PUT /api/voice-assignments/[sectionId]
 *
 * Multi-Voice V2 — Read and write VoiceAssignmentsV2 for a book section.
 *
 * Auth: user must own the book that contains the section.
 * Schema: V2 only (version === 2). V1 offset-based shape was dropped in
 *   the clean-cut migration 20260417030000.
 */

import { NextRequest } from 'next/server';
import { requireAuthWithClient } from '@/lib/api/auth';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';
import { voiceAssignmentsV2Schema } from '@/lib/api/schemas/voice.schema';
import { buildInternalProxyUrl } from '@/lib/storage/internalProxyUrl';
import type { VoiceAssignmentsV2 } from '@/lib/voice/types';

const ROUTE_NAME = 'voice-assignments';

interface RouteParams {
  params: Promise<{ sectionId: string }>;
}

async function fetchOwnedSection(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  sectionId: string,
) {
  const { data, error } = await supabase
    .from('cnt_book_sections')
    .select('id, book_id, voice_assignments, translations')
    .eq('id', sectionId)
    .single();

  if (error || !data) return null;
  return data as { id: string; book_id: string; voice_assignments: unknown | null; translations: unknown | null };
}

/**
 * GET — returns the current V2 voice assignments for a section, or null.
 * Also returns `ttsAudioUrl` as fallback when `voice_assignments.audioUrl` is absent
 * (e.g. audio was generated via agent before dialog was parsed manually).
 */
export async function GET(
  request: NextRequest,
  { params }: RouteParams,
) {
  try {
    const { supabase } = await requireAuthWithClient();
    const { sectionId } = await params;
    const locale = request.nextUrl.searchParams.get('locale') ?? 'de';

    const section = await fetchOwnedSection(supabase, sectionId);
    if (!section) {
      return errors.notFound('Section');
    }

    const va = section.voice_assignments as VoiceAssignmentsV2 | null;
    const hasAudioUrl = va?.version === 2 && typeof va?.audioUrl === 'string' && va.audioUrl.length > 0;

    const translations = section.translations as Record<string, { ttsAudio?: { storagePath?: string; masteredStoragePath?: string } }> | null;
    const ttsAudio = translations?.[locale]?.ttsAudio;

    // Fallback: build proxy URL from translations[locale].ttsAudio.storagePath so the
    // segment editor can show the audio player even when voice_assignments.audioUrl was
    // never persisted (e.g. audio generated via agent pipeline before manual parse).
    let ttsAudioFallbackUrl: string | null = null;
    if (!hasAudioUrl) {
      const storagePath = ttsAudio?.storagePath;
      if (storagePath) {
        // URL is consumed by the client as a fallback-proxy-URL string, then
        // wrapped through `mediaRefFromProxyUrl` to drive `<GDriveAudio>` —
        // which resolves it via direct-GDrive blob-fetch. No Railway bytes.
        ttsAudioFallbackUrl = buildInternalProxyUrl(storagePath);
      }
    }

    return successResponse({
      voiceAssignments: section.voice_assignments ?? null,
      ttsAudioFallbackUrl,
      masteredFileId: ttsAudio?.masteredStoragePath ?? null,
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: ROUTE_NAME,
      apiPath: 'api/voice-assignments/[sectionId].GET',
    });
  }
}

/**
 * PUT — saves V2 voice assignments for a section.
 */
export async function PUT(
  request: NextRequest,
  { params }: RouteParams,
) {
  try {
    const { supabase } = await requireAuthWithClient();
    const { sectionId } = await params;

    const body = await request.json();
    const parsed = voiceAssignmentsV2Schema.safeParse(body);
    if (!parsed.success) {
      return errors.validation('Invalid voice assignments (V2)', {
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
    }

    const section = await fetchOwnedSection(supabase, sectionId);
    if (!section) {
      return errors.notFound('Section');
    }

    const jsonSafe = JSON.parse(JSON.stringify(parsed.data));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: updateError } = await (supabase as any)
      .from('cnt_book_sections')
      .update({ voice_assignments: jsonSafe })
      .eq('id', sectionId);

    if (updateError) {
      return errors.internal('Failed to save voice assignments');
    }

    return successResponse({ saved: true });
  } catch (error) {
    return handleAPIError(error, {
      routeName: ROUTE_NAME,
      apiPath: 'api/voice-assignments/[sectionId].PUT',
    });
  }
}
