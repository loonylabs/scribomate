/**
 * Mira Cards Seed Dispatch Helpers
 *
 * Server-side helpers shared by `/api/mira-cards/{tonight,builder}/initiate`.
 * Lives in `src/lib/services/miraCards/` so the routes themselves stay thin.
 *
 * Forked from `sparkSeedDispatch.ts` because:
 *  - Mira-specific marker `creationMode = 'mira'` (not `'spark'`) — lets
 *    Buchdetail/Reader/Analytics identify Mira books separately
 *  - Mira-specific `miraSeed` JSONB shape (tonight/builder payloads, no
 *    classic/cards)
 *  - Story Spark goes away in Session 3 — Mira must be self-contained
 */

import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';
import type { MiraSeed } from '@/lib/api/schemas/miraCards.schemas';
import type { Json } from '@/lib/supabase/database.types';
import { logger } from '@/lib/logging';
import { ageToTargetGroup, sectionCountForAgeGroup, type MiraCardsAgeGroup } from './miraAgeMapping';

export { ageToTargetGroup, sectionCountForAgeGroup, type MiraCardsAgeGroup };

/**
 * Create a new book row for Mira when the user enters via dashboard-direct-
 * entry (no `bookId` in the request body). Returns the new book's UUID.
 */
export async function createMiraBook(
  userId: string,
  bookLanguage: 'de' | 'en',
  childAge: number,
): Promise<string> {
  const supabase = createJobServiceClient();
  const targetAgeGroup = ageToTargetGroup(childAge);

  const { data, error } = await supabase
    .from('cnt_books')
    .insert({
      user_id: userId,
      title: '',
      book_data: {
        book: {
          language: bookLanguage,
          bookType: 'childrens_book',
          targetAgeGroup,
          creationMode: 'mira',
        },
      } as Json,
    })
    .select('id')
    .single();

  if (error) {
    logger.error('[miraSeedDispatch] Failed to create new Mira book', {
      context: 'miraSeedDispatch',
      error: error.message,
      metadata: { userId },
    });
    throw error;
  }

  return data!.id as string;
}

/**
 * Persist the MiraSeed to `cnt_books.book_data.book.miraSeed`. Marks the
 * book as `creationMode = 'mira'` so the Buchdetail-UI can identify Mira
 * books later. The actual pipeline run + Whiteboard concept persistence is
 * unaffected — this is a UI / debugging marker.
 *
 * The `tonight.injectedCardId` / `builder.injectedCardId` slot (set by the
 * /initiate route after Lore-Injection picks a shimmer card) flows through
 * verbatim — making the chosen shimmer-card debuggable via a DB-query against
 * `book_data->'book'->'miraSeed'->'tonight'->'injectedCardId'`.
 *
 * Read-merge-write semantics. Failures are logged but not re-thrown by the
 * caller (the routes treat persistence as best-effort).
 */
export async function persistMiraSeedToBookData(
  bookId: string,
  seed: MiraSeed,
  derivedPitch: string,
): Promise<void> {
  const supabase = createJobServiceClient();
  const { data, error } = await supabase
    .from('cnt_books')
    .select('book_data')
    .eq('id', bookId)
    .single();

  if (error) {
    logger.warn('[miraSeedDispatch] Failed to read book_data for MiraSeed persist', {
      context: 'miraSeedDispatch',
      error: error.message,
      metadata: { bookId },
    });
    throw error;
  }

  const bookData = (data?.book_data ?? {}) as Record<string, unknown>;
  const bookMeta = (bookData.book ?? {}) as Record<string, unknown>;

  const targetAgeGroup = ageToTargetGroup(seed.childAge);

  const merged: Record<string, unknown> = {
    ...bookData,
    book: {
      ...bookMeta,
      creationMode: 'mira',
      language: seed.bookLanguage,
      targetAgeGroup,
      miraSeed: {
        mode: seed.mode,
        childAge: seed.childAge,
        childName: seed.childName,
        bookLanguage: seed.bookLanguage,
        tonight: seed.tonight ?? null,
        builder: seed.builder ?? null,
        derivedPitch,
        seededAt: new Date().toISOString(),
      },
    },
  };

  const { error: updateError } = await supabase
    .from('cnt_books')
    .update({ book_data: merged as Json })
    .eq('id', bookId);

  if (updateError) {
    logger.warn('[miraSeedDispatch] Failed to update book_data with MiraSeed', {
      context: 'miraSeedDispatch',
      error: updateError.message,
      metadata: { bookId },
    });
    throw updateError;
  }
}

/** Update last_kid_name + last_kid_age on user_profiles. Used after a successful initiate. */
export async function updateLastKidInfo(
  userId: string,
  name: string,
  age: number,
): Promise<void> {
  const supabase = createJobServiceClient();
  const { error } = await supabase
    .from('user_profiles')
    .update({ last_kid_name: name, last_kid_age: age })
    .eq('id', userId);

  if (error) {
    logger.warn('[miraSeedDispatch] Failed to update last_kid_info', {
      context: 'miraSeedDispatch',
      error: error.message,
      metadata: { userId },
    });
    // Non-fatal — story creation continues
  }
}
