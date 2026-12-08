/**
 * GET /api/exports/section-translation/history/[bookId]?locale=en
 * GET /api/exports/section-translation/history/[bookId]?locale=all
 *
 * Returns all sections for a book with their translation status.
 *
 * - `locale=<code>`: Returns status for a specific locale (used by TranslationDetail)
 * - `locale=all`: Returns raw translations JSONB per section (used by Timeline Editor
 *   to determine available languages and build translated chapters)
 *
 * @since Translation Detail Panel (TR02)
 * @updated TR04 — Added `locale=all` support for Timeline language switching
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import type { SectionTranslation, SectionTranslations } from '@/shared/types/translation.types';
import { buildInternalProxyUrl } from '@/lib/storage/internalProxyUrl';

export interface SectionTranslationStatus {
  sectionId: string;
  sectionName: string;
  sectionOrder: number;
  hasTranslation: boolean;
  translatedName?: string;
  translatedContent?: string;
  translatedAt?: string;
  hasTtsAudio: boolean;
  ttsAudioDurationMs?: number;
  ttsAudioDownloadUrl?: string;
}

export interface TranslationHistoryResponse {
  success: boolean;
  data: {
    sections: SectionTranslationStatus[];
    summary: {
      totalSections: number;
      translatedSections: number;
      sectionsWithTts: number;
    };
    bookLanguage: string;
  };
}

/** Response shape for locale=all */
export interface TranslationAllLocalesResponse {
  success: boolean;
  data: {
    sections: Array<{
      id: string;
      name: string;
      translations: SectionTranslations;
    }>;
    bookLanguage: string;
  };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> }
) {
  try {
    const { user, supabase } = await requireAuthWithClient();
    const { bookId } = await params;
    const locale = request.nextUrl.searchParams.get('locale');

    if (!locale) {
      return NextResponse.json(
        { error: 'Missing locale query parameter' },
        { status: 400 }
      );
    }

    // Fetch book language from book_data JSONB
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', bookId)
      .single();

    if (bookError || !book) {
      return NextResponse.json(
        { error: 'Book not found', details: bookError?.message },
        { status: 404 }
      );
    }

    const bookData = book.book_data as Record<string, any> | null;
    const bookLanguage = bookData?.book?.language || 'de';

    // Fetch all sections for this book
    const { data: sections, error: sectionError } = await supabase
      .from('cnt_book_sections')
      .select('id, name, section_order, translations')
      .eq('book_id', bookId)
      .order('section_order', { ascending: true });

    if (sectionError) {
      return NextResponse.json(
        { error: 'Failed to fetch sections', details: sectionError.message },
        { status: 500 }
      );
    }

    // ── locale=all: return raw translations JSONB per section ──
    if (locale === 'all') {
      const allResponse: TranslationAllLocalesResponse = {
        success: true,
        data: {
          sections: (sections || []).map((section) => ({
            id: section.id,
            name: section.name,
            translations: (section.translations as SectionTranslations) || {},
          })),
          bookLanguage,
        },
      };
      return NextResponse.json(allResponse);
    }

    // ── locale=<code>: return per-locale status (original behavior) ──

    // Build status array
    let translatedCount = 0;
    let ttsCount = 0;

    const statuses: SectionTranslationStatus[] = (sections || []).map((section, index) => {
      const translations = (section.translations as Record<string, SectionTranslation>) || {};
      const translation = translations[locale];
      const hasTranslation = !!translation?.content;
      const hasTtsAudio = !!translation?.ttsAudio?.storagePath;

      if (hasTranslation) translatedCount++;
      if (hasTtsAudio) ttsCount++;

      return {
        sectionId: section.id,
        sectionName: section.name,
        sectionOrder: section.section_order ?? index,
        hasTranslation,
        translatedName: translation?.name,
        translatedContent: translation?.content,
        translatedAt: translation?.translatedAt,
        hasTtsAudio,
        ttsAudioDurationMs: translation?.ttsAudio?.audioDurationMs,
        ttsAudioDownloadUrl: translation?.ttsAudio?.storagePath
          ? buildInternalProxyUrl(translation.ttsAudio.storagePath)
          : undefined,
      };
    });

    const response: TranslationHistoryResponse = {
      success: true,
      data: {
        sections: statuses,
        summary: {
          totalSections: statuses.length,
          translatedSections: translatedCount,
          sectionsWithTts: ttsCount,
        },
        bookLanguage,
      },
    };

    return NextResponse.json(response);
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'section-translation/history',
      apiPath: 'GET /api/exports/section-translation/history/[bookId]',
    });
  }
}
