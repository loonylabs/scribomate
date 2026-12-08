/**
 * checkBookHasIllustrationData
 *
 * Pre-flight check used by the One-Click "Illustriertes Buch (Lite)" flow.
 * The Lite pipeline always overwrites — but if the user has previously done
 * Advanced-mode work on this book (extracted characters, generated moments
 * or images), we want to confirm the destructive overwrite via a modal
 * before kicking off.
 *
 * Returns flags so the UI can show a precise message ("Du hast bereits 3
 * Charaktere und 5 Moments — Lite überschreibt diese." — "you already have
 * 3 characters and 5 moments — Lite overwrites them") rather than a
 * generic warning.
 *
 * Surface-agnostic: the same function works for Story-Spark and Whiteboard
 * books because both write into the same domain tables.
 */

import type { SupabaseServiceClient } from '@/lib/services/jobs/types';
import { logger } from '@/lib/logging';

export interface IllustrationDataPresence {
  /** Number of cnt_book_entities rows linked to this book (Characters used). */
  characterCount: number;
  /** Number of moments aggregated across all sections (book_data.illustration.sections.*.moments). */
  momentCount: number;
  /** Number of characters that already have at least one image variant. */
  charactersWithImageCount: number;
  /** Number of section moments that already have an image. */
  momentsWithImageCount: number;
  /** True iff any of the four counts above is > 0. Convenience for the UI. */
  hasAny: boolean;
}

const EMPTY_RESULT: IllustrationDataPresence = {
  characterCount: 0,
  momentCount: 0,
  charactersWithImageCount: 0,
  momentsWithImageCount: 0,
  hasAny: false,
};

interface IllustrationSectionSlice {
  moments?: Array<{
    id?: string;
    image?: { storagePath?: string; imageUrl?: string } | null;
  }>;
}

interface IllustrationCharacterSlice {
  defaultRender?: { image?: unknown } | null;
  variantRenders?: Record<string, { image?: unknown } | null> | null;
}

interface IllustrationSlice {
  sections?: Record<string, IllustrationSectionSlice | undefined>;
  characters?: IllustrationCharacterSlice[] | null;
}

interface BookDataSlice {
  illustration?: IllustrationSlice;
}

export async function checkBookHasIllustrationData(
  supabase: SupabaseServiceClient,
  bookId: string,
): Promise<IllustrationDataPresence> {
  try {
    // 1. Character count via cnt_book_entities (link table — counts characters
    //    actually attached to this book, not world-global ones).
    const { count: characterCount, error: charCountError } = await supabase
      .from('cnt_book_entities')
      .select('id', { count: 'exact', head: true })
      .eq('book_id', bookId);

    if (charCountError) {
      logger.warn('checkBookHasIllustrationData — character count failed', {
        context: 'checkBookHasIllustrationData',
        metadata: { bookId },
        error: charCountError.message,
      });
    }

    // 2. Read the book's illustration JSONB to count moments + image presence.
    const { data: bookRow, error: bookError } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', bookId)
      .maybeSingle();

    if (bookError || !bookRow) {
      logger.warn('checkBookHasIllustrationData — book read failed', {
        context: 'checkBookHasIllustrationData',
        metadata: { bookId },
        error: bookError?.message,
      });
      return {
        ...EMPTY_RESULT,
        characterCount: characterCount ?? 0,
        hasAny: (characterCount ?? 0) > 0,
      };
    }

    const illustration = (bookRow.book_data as BookDataSlice | null)?.illustration ?? null;

    // 3. Walk illustration.sections to tally moments + moment-images.
    let momentCount = 0;
    let momentsWithImageCount = 0;
    const sections = illustration?.sections ?? {};
    for (const sectionId of Object.keys(sections)) {
      const moments = sections[sectionId]?.moments ?? [];
      momentCount += moments.length;
      for (const moment of moments) {
        if (moment.image?.imageUrl || moment.image?.storagePath) {
          momentsWithImageCount += 1;
        }
      }
    }

    // 4. Walk illustration.characters to tally rendered characters.
    let charactersWithImageCount = 0;
    const charsArray = illustration?.characters ?? [];
    for (const ch of charsArray) {
      const hasDefault = !!ch.defaultRender?.image;
      const hasVariant = ch.variantRenders
        ? Object.values(ch.variantRenders).some((v) => !!v?.image)
        : false;
      if (hasDefault || hasVariant) {
        charactersWithImageCount += 1;
      }
    }

    const result: IllustrationDataPresence = {
      characterCount: characterCount ?? 0,
      momentCount,
      charactersWithImageCount,
      momentsWithImageCount,
      hasAny:
        (characterCount ?? 0) > 0 ||
        momentCount > 0 ||
        charactersWithImageCount > 0 ||
        momentsWithImageCount > 0,
    };

    return result;
  } catch (err) {
    logger.error('checkBookHasIllustrationData — unexpected', {
      context: 'checkBookHasIllustrationData',
      metadata: { bookId },
      error: err instanceof Error ? err.message : String(err),
    });
    return EMPTY_RESULT;
  }
}
