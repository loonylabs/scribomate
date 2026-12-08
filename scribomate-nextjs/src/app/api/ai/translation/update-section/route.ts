/**
 * PATCH /api/ai/translation/update-section
 *
 * Updates an existing translation for a section (user edits).
 * Preserves ttsAudio reference and updates translatedAt timestamp.
 *
 * @since Translation Detail Panel (TR02)
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, validateBody, handleAPIError } from '@/lib/api';
import { updateTranslationRequestSchema } from '@/lib/api/schemas/translation.schemas';
import type { SectionTranslation } from '@/shared/types/translation.types';

export async function PATCH(request: NextRequest) {
  try {
    const { user, supabase } = await requireAuthWithClient();

    const body = await request.json();
    const validation = validateBody(body, updateTranslationRequestSchema);
    if (!validation.success) {
      return validation.response;
    }

    const { sectionId, bookId, targetLocale, translatedName, translatedContent } = validation.data;

    // Read current translations
    const { data: section, error: fetchError } = await supabase
      .from('cnt_book_sections')
      .select('translations')
      .eq('id', sectionId)
      .single();

    if (fetchError) {
      return NextResponse.json(
        { error: 'Section not found', details: fetchError.message },
        { status: 404 }
      );
    }

    // Merge update into existing translations
    const existingTranslations = (section.translations as Record<string, SectionTranslation>) || {};
    const existingLocaleTranslation = existingTranslations[targetLocale];
    const translatedAt = new Date().toISOString();

    const updatedTranslations = {
      ...existingTranslations,
      [targetLocale]: {
        name: translatedName,
        content: translatedContent,
        translatedAt,
        // Preserve existing ttsAudio
        ttsAudio: existingLocaleTranslation?.ttsAudio || null,
      },
    };

    const { error: updateError } = await supabase
      .from('cnt_book_sections')
      .update({ translations: updatedTranslations })
      .eq('id', sectionId);

    if (updateError) {
      return NextResponse.json(
        { error: 'Failed to update translation', details: updateError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        translatedName,
        translatedContent,
        targetLocale,
        translatedAt,
      },
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'translation/update-section',
      apiPath: 'PATCH /api/ai/translation/update-section',
    });
  }
}
