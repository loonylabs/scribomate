/**
 * GET /api/exports/section-audio/history/{bookId}
 *
 * Returns audio export status for all sections of a book.
 * For each section, returns:
 * - Whether audio exists (from cnt_book_sections.translations[bookLanguage].ttsAudio)
 * - Whether content changed since last audio export
 * - Download URL if audio exists
 *
 * @since Audio Export Feature v1.0
 * @updated AUD01 - Audio state reads from sections (canonical), not sys_jobs_export
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import type { SectionTranslations, SectionTranslationTTS } from '@/shared/types/translation.types';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { pickPlayableMediaRef } from '@/lib/services/audio-mastering';

/**
 * Soft limit for TTS display (per chunk)
 * Actual limit is handled by chunking service - no hard block needed
 */
const TTS_CHUNK_SIZE = 4096;

/**
 * Section audio status
 */
interface SectionAudioStatus {
  sectionId: string;
  sectionName: string;
  hasContent: boolean;
  characterCount: number;
  /** @deprecated No longer used for blocking - chunking handles long content */
  maxCharacters: number;
  /** Indicates that chunking is supported for long content */
  chunkingEnabled: boolean;
  hasAudio: boolean;
  contentChanged: boolean;
  lastExport: {
    completedAt: string | null;
    expiresAt: null;
    audioDurationMs: number | null;
    audioFormat: null;
    fileSizeBytes: null;
    ttsVoice: string | null;
    ttsStylePrompt: string | null;
  } | null;
  /**
   * Typed media reference for the section-audio blob.
   *
   * Consumers MUST render this via `<GDriveAudio mediaRef={mediaRef}>`
   * (or equivalent). The previous behavior — `<audio src={downloadUrl}>`
   * with a proxy-URL string — triggered stealth Railway egress via
   * `<audio preload>`. Use the typed reference instead.
   */
  mediaRef: MediaRef | null;
  /**
   * Direct Google-Drive download URL (zero Railway egress). Used by the
   * Download button in `<AudioPlayerControls>`. `null` when no audio exists.
   */
  downloadUrl: string | null;
  activeJob: {
    id: string;
    status: 'PENDING' | 'PROCESSING';
  } | null;
  /**
   * Full ttsAudio entry (incl. mastering fields) for this section/locale.
   * Drives the AM03 `<MasterButton>` state machine on the client without
   * an extra round-trip per section.
   */
  ttsAudio: SectionTranslationTTS | null;
}

/**
 * GET handler - Fetch audio export history for all sections
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> }
) {
  try {
    // Await params (Next.js 15+ requirement)
    const { bookId } = await params;

    // 1. Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return errors.unauthorized();
    }

    // 2. Verify book exists and belongs to user; get book language for translations lookup
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id, book_data')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Book');
    }

    const bookData = (book as { id: string; book_data: Record<string, any> | null }).book_data;
    const bookLanguage: string = bookData?.book?.language ?? 'de';

    // 3. Fetch all sections including translations (canonical audio state — AUD01)
    const { data: sectionsData, error: sectionsError } = await supabase
      .from('cnt_book_sections')
      .select('id, name, content_updated_at, selected_draft, rewrite, translations')
      .eq('book_id', bookId)
      .order('section_order', { ascending: true });

    const sections = sectionsData as {
      id: string;
      name: string;
      content_updated_at: string | null;
      selected_draft: { content?: string } | null;
      rewrite: { content?: string } | null;
      translations: unknown;
    }[] | null;

    if (sectionsError) {
      throw new Error(`Failed to fetch sections: ${sectionsError.message}`);
    }

    if (!sections || sections.length === 0) {
      return NextResponse.json(
        {
          success: true,
          sections: [],
          message: 'No sections found for this book',
        },
        { status: 200 }
      );
    }

    // 4. Fetch only active jobs (PENDING/PROCESSING) — completed state lives in sections now
    const { data: activeJobsData, error: jobsError } = (await supabase
      .from('sys_jobs_export')
      .select('id, section_id, status')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .eq('export_type', 'section-audio')
      .in('status', ['PENDING', 'PROCESSING'])) as {
      data: { id: string; section_id: string; status: string }[] | null;
      error: any;
    };

    if (jobsError) {
      throw new Error(`Failed to fetch active audio jobs: ${jobsError.message}`);
    }

    // Index active jobs by section_id for O(1) lookup
    const activeJobBySectionId = new Map<string, { id: string; status: string }>();
    for (const job of activeJobsData ?? []) {
      if (job.section_id && !activeJobBySectionId.has(job.section_id)) {
        activeJobBySectionId.set(job.section_id, job);
      }
    }

    // 5. Build status for each section
    const sectionStatuses: SectionAudioStatus[] = sections.map((section) => {
      const sectionTranslations = section.translations as unknown as SectionTranslations | null;
      const ttsAudio = sectionTranslations?.[bookLanguage]?.ttsAudio ?? null;

      const hasAudio = !!ttsAudio?.storagePath;
      // AM03: prefer mastered over original via `pickPlayableMediaRef`. The
      // helper also strips legacy `/api/storage/proxy?id=...` URLs down to
      // the bare GDrive fileId.
      const mediaRef: MediaRef | null = pickPlayableMediaRef(ttsAudio);
      const downloadUrl: string | null = mediaRef
        ? `https://drive.google.com/uc?id=${mediaRef.kind === 'gdrive' ? mediaRef.fileId : ''}&export=download`
        : null;

      // contentChanged: content_updated_at vs ttsAudio.generatedAt
      let contentChanged = true;
      if (ttsAudio?.generatedAt && section.content_updated_at) {
        contentChanged =
          new Date(section.content_updated_at) > new Date(ttsAudio.generatedAt);
      }

      // Get content for TTS (rewrite > selected_draft)
      const content =
        section.rewrite?.content?.trim() || section.selected_draft?.content?.trim() || '';
      const hasContent = content.length > 0;
      const characterCount = content.length;

      const activeJob = activeJobBySectionId.get(section.id) ?? null;

      return {
        sectionId: section.id,
        sectionName: section.name || 'Untitled Section',
        hasContent,
        characterCount,
        maxCharacters: TTS_CHUNK_SIZE,
        chunkingEnabled: true,
        hasAudio,
        contentChanged,
        lastExport: ttsAudio
          ? {
              completedAt: ttsAudio.generatedAt,
              expiresAt: null,
              audioDurationMs: ttsAudio.audioDurationMs ?? null,
              audioFormat: null,
              fileSizeBytes: null,
              ttsVoice: ttsAudio.ttsVoice ?? null,
              ttsStylePrompt: ttsAudio.ttsStylePrompt ?? null,
            }
          : null,
        mediaRef,
        downloadUrl,
        activeJob: activeJob
          ? {
              id: activeJob.id,
              status: activeJob.status as 'PENDING' | 'PROCESSING',
            }
          : null,
        ttsAudio: ttsAudio ?? null,
      };
    });

    // 6. Return results
    return NextResponse.json(
      {
        success: true,
        bookId,
        sections: sectionStatuses,
        summary: {
          totalSections: sectionStatuses.length,
          sectionsWithAudio: sectionStatuses.filter((s) => s.hasAudio).length,
          sectionsNeedingUpdate: sectionStatuses.filter((s) => s.hasAudio && s.contentChanged)
            .length,
          sectionsProcessing: sectionStatuses.filter((s) => s.activeJob !== null).length,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error', { context: 'AudioExportsHistory', error: errorMessage });
    return errors.internal();
  }
}
