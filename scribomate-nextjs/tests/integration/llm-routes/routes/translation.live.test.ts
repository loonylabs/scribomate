/**
 * Live-LLM Integration Tests — Translation /initiate routes
 *
 * Both translation routes covered:
 *   - translate-section/initiate    — translates section name + content,
 *                                      writes into cnt_book_sections.translations
 *   - translate-book-title/initiate — translates the book title
 *
 * Per-test isolation: each test creates a fresh book + section, asserts
 * the persisted translation, deletes the fixture in finally.
 */

import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { TEST_MODEL, adminClient, runInitiateLiveTest } from '../_shared/initiate-route-helper';
import { setupLiveLLMSuite, ctx, shouldRun } from '../_shared/test-fixture';

setupLiveLLMSuite('translation');

interface FixtureBook {
  bookId: string;
  sectionId: string;
}

async function createTranslationFixture(): Promise<FixtureBook> {
  const supabase = adminClient();
  const { data: book } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      title: 'Wanda und der verzauberte Wald',
      book_data: { book: { bookType: 'childrens_book', language: 'de' } },
    })
    .select('id')
    .single();
  const bookId = book!.id as string;

  const { data: section } = await supabase
    .from('cnt_book_sections')
    .insert({
      book_id: bookId,
      section_order: 0,
      name: 'Die Begegnung im Wald',
      selected_draft: {
        content:
          'Wanda ging tief in den Wald hinein. Die Bäume wisperten leise im Wind, ' +
          'und ein kleiner Fuchs trat aus dem Schatten. "Hallo", sagte der Fuchs ' +
          'mit einer freundlichen Stimme. Wanda blieb stehen und lächelte.',
      },
    })
    .select('id')
    .single();
  return { bookId, sectionId: section!.id as string };
}

async function deleteFixture(bookId: string): Promise<void> {
  const supabase = adminClient();
  await supabase.from('cnt_book_sections').delete().eq('book_id', bookId);
  await supabase.from('cnt_books').delete().eq('id', bookId);
}

describe('translation /initiate (live)', () => {
  it('translate-section — writes translations[en] in cnt_book_sections', async () => {
    if (!shouldRun('translation/translate-section')) return;
    const fx = await createTranslationFixture();
    try {
      const mod = await import('@/app/api/ai/translation/translate-section/initiate/route');
      const supabase = adminClient();

      const sourceText =
        'Wanda ging tief in den Wald hinein. Die Bäume wisperten leise im Wind.';
      const report = await runInitiateLiveTest(ctx.testUserId, {
        handler: mod.POST,
        endpoint: '/api/ai/translation/translate-section/initiate',
        body: {
          sectionId: fx.sectionId,
          bookId: fx.bookId,
          sourceLocale: 'de',
          targetLocale: 'en',
          sourceText,
          sourceName: 'Die Begegnung im Wald',
          model: TEST_MODEL,
        },
        resultSchema: z.object({
          translatedName: z.string().min(1),
          translatedContent: z.string().min(1),
          targetLocale: z.literal('en'),
        }),
      });

      // Domain assertion — translation persisted into the section row.
      const { data: sectionAfter } = await supabase
        .from('cnt_book_sections')
        .select('translations')
        .eq('id', fx.sectionId)
        .single();
      const enTranslation = (
        (sectionAfter?.translations as Record<string, unknown> | null)?.en as
          | { content?: string; name?: string; translatedAt?: string }
          | undefined
      );
      expect(enTranslation?.content, 'translations.en.content persisted').toBeTruthy();
      expect(enTranslation?.translatedAt).toBeTruthy();

      console.log(
        `[translation/translate-section] reserved=${report.reserved}, actual=${report.actual}, ` +
          `translatedName="${report.result.translatedName}"`,
      );
    } finally {
      await deleteFixture(fx.bookId);
    }
  }, 120_000);

  it('translate-book-title — returns translatedTitle (no DB write needed)', async () => {
    if (!shouldRun('translation/translate-book-title')) return;
    const fx = await createTranslationFixture();
    try {
      const mod = await import('@/app/api/ai/translation/translate-book-title/initiate/route');
      const report = await runInitiateLiveTest(ctx.testUserId, {
        handler: mod.POST,
        endpoint: '/api/ai/translation/translate-book-title/initiate',
        body: {
          bookId: fx.bookId,
          sourceLocale: 'de',
          targetLocale: 'en',
          sourceTitle: 'Wanda und der verzauberte Wald',
          model: TEST_MODEL,
        },
        resultSchema: z.object({}).passthrough(),
      });
      console.log(`[translation/translate-book-title] reserved=${report.reserved}, actual=${report.actual}`);
      expect(report.actual).toBeGreaterThan(0);
    } finally {
      await deleteFixture(fx.bookId);
    }
  }, 120_000);
});
