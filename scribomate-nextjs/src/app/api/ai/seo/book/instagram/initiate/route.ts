/**
 * POST /api/ai/seo/book/instagram/initiate
 *
 * Generates Instagram-Reel metadata (hook + CTA + caption + hashtags) for a
 * book and persists it into `book_data.book.seo.instagram`. Existing
 * YouTube/TikTok buckets are preserved on update.
 *
 * No `appUrl` because Instagram convention is "link in bio" — the on-video
 * CTA never carries a domain. Hashtags are capped at 5 (Instagram hard
 * limit since December 2025).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { generateBookSeoInstagramSchema } from '@/lib/api/schemas/seo.schema';
import { generateBookInstagramUseCase } from '@/usecases/ai-usecases/seo';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ScribomateBookData } from '@/types/ScribomateBookData';
import type { Json } from '@/lib/supabase/database.types';
/**
 * Legacy Story-Spark concept shape — kept locally for the fallback path that
 * reads `book_data.concept` on old Story-Spark books. New books use the
 * Whiteboard pipeline; see WhiteboardStoryConcept in whiteboard-story.types.
 */
interface StoryConcept {
  premise?: string;
  chapters?: Array<{ index: number; outline?: string; title?: string }>;
  setting?: { name: string; description: string };
  mainCharacter?: { name?: string; description?: string; traits?: string[] };
}
import type { WhiteboardStoryConfig } from '@/shared/types/whiteboard-story.types';
import type { z } from 'zod';

type Input = z.infer<typeof generateBookSeoInstagramSchema>;
type Result = { seo: unknown };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'generate-book-seo-instagram',
  module: 'Book Creator',
  action: 'SEO Instagram Generate',
  endpoint: '/api/ai/seo/book/instagram/initiate',
  requestSchema: generateBookSeoInstagramSchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const { bookId, model, channelName } = input;

    const { data: book, error: bookError } = await serviceClient
      .from('cnt_books')
      .select('title, book_data')
      .eq('id', bookId)
      .eq('user_id', userId)
      .single() as { data: { title: string; book_data: ScribomateBookData | null } | null; error: unknown };

    if (bookError || !book) {
      throw new Error('Book not found');
    }

    const bookDataFull = book.book_data || ({} as Record<string, unknown>);
    const bookData = (bookDataFull as ScribomateBookData)?.book || {};
    const locale: Locale = (bookData.language as Locale) || 'de';

    const storySparkConcept = (bookDataFull as Record<string, unknown>).concept as StoryConcept | undefined;
    const whiteboardConfig = (bookData as Record<string, unknown>).whiteboardStoryConfig as WhiteboardStoryConfig | undefined;
    const whiteboardConcept = whiteboardConfig?.concept;

    const genreStr = [bookData.genre?.name, bookData.genre?.description].filter(Boolean).join(' — ') || undefined;
    const settingStr = [bookData.setting?.name, bookData.setting?.description].filter(Boolean).join(' — ')
      || whiteboardConcept?.setting?.description
      || (storySparkConcept?.setting ? `${storySparkConcept.setting.name} — ${storySparkConcept.setting.description}` : undefined)
      || undefined;
    const audienceStr = [bookData.audience?.name, bookData.audience?.description].filter(Boolean).join(' — ') || undefined;
    const storyPremise = storySparkConcept?.premise || whiteboardConcept?.plot?.premise || bookData.plot?.description || undefined;
    const targetAgeGroup = (bookData as Record<string, unknown>).targetAgeGroup as string | undefined;

    const characters: string[] = [];
    const characterDetails = await loadBookCharacterDetails(bookId, serviceClient);
    if (characterDetails.length > 0) {
      const protagonist = characterDetails.find((c) => c.isProtagonist) ?? characterDetails[0];
      if (protagonist) characters.push(`${protagonist.name}: ${protagonist.description ?? ''}`.trim());
      const supporting = characterDetails.filter((c) => c !== protagonist).slice(0, 2);
      for (const c of supporting) {
        const label = c.role ? ` (${c.role})` : '';
        characters.push(`${c.name}${label}`);
      }
    } else {
      const mainChar = storySparkConcept?.mainCharacter || whiteboardConcept?.mainCharacter;
      if (mainChar) characters.push(`${mainChar.name}: ${mainChar.description}`);
    }

    const result = await generateBookInstagramUseCase.execute({
      prompt: {
        bookTitle: book.title,
        genre: genreStr,
        setting: settingStr,
        audience: audienceStr,
        storyPremise,
        characters: characters.length > 0 ? characters : undefined,
        channelName: channelName || undefined,
        targetAgeGroup,
      },
      bookLanguage: locale,
      model,
    });

    const r = result as typeof result & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: { seo: result.seo },
      model: result.model || model,
      provider: r.provider ?? 'unknown',
      inputTokens: result.inputTokens ?? 0,
      outputTokens: result.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result, input, userId, supabase) => {
    // Atomic per-bucket write — see comment in /generate/initiate for rationale.
    const { error } = await supabase.rpc('set_book_seo_bucket', {
      p_book_id: input.bookId,
      p_user_id: userId,
      p_bucket: 'instagram',
      p_value: result.data.seo as unknown as Json,
    });

    if (error) {
      throw new Error(`Failed to persist Instagram SEO bucket: ${error.message}`);
    }

    return result.data;
  },
});
