/**
 * POST /api/ai/seo/book/generate/initiate (R42 / lj07)
 *
 * R42 migration of `seo/book/generate`. Worker loads book + sections +
 * characters + keyword enrichment, runs the LLM, persists the SEO block
 * into book_data.book.seo.youtube (the `youtube` bucket of the per-platform
 * BookSeoMetadata container — see `BookSeoMetadata` in series.types.ts).
 * Existing `tiktok` / `instagram` buckets are preserved on update.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { generateBookSeoSchema } from '@/lib/api/schemas/seo.schema';
import { generateBookSeoUseCase, type BookSeoInput } from '@/usecases/ai-usecases/seo';
import { createBookSectionRepository } from '@/repositories/book-section.repository';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';
import { enrichSeoPromptKeywords } from '@/lib/keyword-intelligence/enrichment';
import type { ContentTypeLens, KeywordLanguage } from '@/lib/keyword-intelligence/types';
import type { SeoKeywordSelection } from '@/types/ScribomateBookData';
import type { Locale } from '@/lib/ai/schemas/types';
import type { SectionSummary, ScribomateBookData } from '@/types/ScribomateBookData';
import type { Json } from '@/lib/supabase/database.types';
import type { SeriesEpisodeRow, SeriesRow, EpisodeData } from '@/types/series.types';
import type { WhiteboardStoryConfig } from '@/shared/types/whiteboard-story.types';

/**
 * Legacy Story-Spark concept shape — kept locally for the fallback path that
 * reads `book_data.concept` on old Story-Spark books. New books store the
 * concept under `book_data.book.whiteboardStoryConfig.concept` via the
 * Whiteboard pipeline (Story Spark Reimagined refactor).
 */
interface StoryConcept {
  premise?: string;
  chapters?: Array<{ index: number; outline?: string; title?: string }>;
  setting?: { name: string; description: string };
  mainCharacter?: { name?: string; description?: string; traits?: string[] };
}
import type { z } from 'zod';

type Input = z.infer<typeof generateBookSeoSchema>;
type Result = { seo: unknown };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'generate-book-seo-metadata',
  module: 'Book Creator',
  action: 'SEO Generate',
  endpoint: '/api/ai/seo/book/generate/initiate',
  requestSchema: generateBookSeoSchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const { bookId, model, episodeId, channelName, footerText } = input;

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

    const sectionRepo = createBookSectionRepository(serviceClient);
    const sections = await sectionRepo.loadByBookId(bookId);
    const sortedSections = sections.sort((a, b) => a.sectionOrder - b.sectionOrder);
    const sectionContext = sortedSections.map((s, i) => {
      const summary = s.summary as SectionSummary | undefined;
      if (summary?.plotProgression || summary?.endState) {
        return { title: s.name, summary: summary.plotProgression || summary.endState };
      }
      const sparkOutline = storySparkConcept?.chapters?.find((c) => c.index === i)?.outline;
      if (sparkOutline) return { title: s.name, summary: sparkOutline };
      const wbOutline = whiteboardConcept?.sections?.find((c) => c.index === i)?.outline;
      if (wbOutline) return { title: s.name, summary: wbOutline };
      if (s.description) return { title: s.name, summary: s.description };
      return { title: s.name, summary: undefined };
    });

    const genreStr = [bookData.genre?.name, bookData.genre?.description].filter(Boolean).join(' — ') || undefined;
    const settingStr = [bookData.setting?.name, bookData.setting?.description].filter(Boolean).join(' — ')
      || whiteboardConcept?.setting?.description
      || (storySparkConcept?.setting ? `${storySparkConcept.setting.name} — ${storySparkConcept.setting.description}` : undefined)
      || undefined;
    const plotStr = bookData.plot?.description || storySparkConcept?.premise || whiteboardConcept?.plot?.premise || undefined;
    const audienceStr = [bookData.audience?.name, bookData.audience?.description].filter(Boolean).join(' — ') || undefined;
    const storyPremise = storySparkConcept?.premise || whiteboardConcept?.plot?.premise || bookData.plot?.description || undefined;

    const characters: string[] = [];
    const characterDetails = await loadBookCharacterDetails(bookId, serviceClient);
    if (characterDetails.length > 0) {
      const protagonist = characterDetails.find((c) => c.isProtagonist) ?? characterDetails[0];
      if (protagonist) characters.push(`${protagonist.name}: ${protagonist.description ?? ''}`.trim());
      for (const c of characterDetails) {
        if (c === protagonist) continue;
        const label = c.role ? ` (${c.role})` : '';
        characters.push(`${c.name}${label}`);
      }
    } else {
      const mainChar = storySparkConcept?.mainCharacter || whiteboardConcept?.mainCharacter;
      if (mainChar) characters.push(`${mainChar.name}: ${mainChar.description}`);
      if (whiteboardConcept?.supportingCharacters?.length) {
        for (const sc of whiteboardConcept.supportingCharacters) {
          characters.push(`${sc.name} (${sc.role})`);
        }
      }
    }

    const keyMoments = bookData.plot?.keyMoments?.length ? bookData.plot.keyMoments : undefined;

    let seriesContext: BookSeoInput['seriesContext'] = undefined;
    if (episodeId) {
      const { data: episode } = await serviceClient
        .from('cnt_series_episodes')
        .select(`episode_number, series:cnt_series!inner ( id, user_id, title, series_data )`)
        .eq('id', episodeId)
        .single() as {
          data: Pick<SeriesEpisodeRow, 'episode_number'> & { series: Pick<SeriesRow, 'id' | 'user_id' | 'title' | 'series_data'> } | null;
          error: unknown;
        };
      if (episode && episode.series.user_id === userId) {
        const { data: previousEpisodes } = await serviceClient
          .from('cnt_series_episodes')
          .select('episode_number, title, episode_data')
          .eq('series_id', episode.series.id)
          .lt('episode_number', episode.episode_number)
          .order('episode_number', { ascending: true })
          .limit(5) as { data: Array<{ episode_number: number; title: string; episode_data: Record<string, unknown> | null }> | null };
        const prevEpisodesContext = previousEpisodes?.map((ep) => ({
          number: ep.episode_number,
          title: ep.title,
          summary: (ep.episode_data as EpisodeData | null)?.bookSummary,
        })) || [];
        seriesContext = {
          seriesTitle: episode.series.title,
          episodeNumber: episode.episode_number,
          previousEpisodes: prevEpisodesContext.length > 0 ? prevEpisodesContext : undefined,
        };
      }
    }

    const targetAgeGroup = (bookData as Record<string, unknown>).targetAgeGroup as string | undefined;
    const userKeywords = bookData.seoKeywords as SeoKeywordSelection | undefined;
    const enrichmentContentType: ContentTypeLens = userKeywords?.contentType ?? 'video';
    const enrichment = await enrichSeoPromptKeywords({
      bookTitle: book.title,
      genre: genreStr,
      audience: audienceStr,
      userKeywords,
      contentType: enrichmentContentType,
      language: locale as KeywordLanguage,
      supabase: serviceClient,
    });

    const result = await generateBookSeoUseCase.execute({
      prompt: {
        bookTitle: book.title,
        genre: genreStr,
        setting: settingStr,
        plot: plotStr,
        audience: audienceStr,
        bookType: bookData.bookType,
        storyPremise,
        characters: characters.length > 0 ? characters : undefined,
        keyMoments,
        sections: sectionContext,
        seriesContext,
        channelName: channelName || undefined,
        targetAgeGroup,
        footerText: footerText || undefined,
        mandatoryKeywords:
          enrichment.mandatory.length > 0
            ? enrichment.mandatory.map((m) => ({ keyword: m.keyword, score: m.opportunity_score ?? 0 }))
            : undefined,
        suggestedKeywords:
          enrichment.suggested.length > 0
            ? enrichment.suggested.map((s) => ({ keyword: s.keyword, score: s.score }))
            : undefined,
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
    // Atomic per-bucket write — set_book_seo_bucket takes a row-lock so
    // concurrent /tiktok and /instagram writes on the same book do not race
    // (the "Generate all" button fires three jobs in parallel).
    const { error } = await supabase.rpc('set_book_seo_bucket', {
      p_book_id: input.bookId,
      p_user_id: userId,
      p_bucket: 'youtube',
      p_value: result.data.seo as unknown as Json,
    });

    if (error) {
      throw new Error(`Failed to persist YouTube SEO bucket: ${error.message}`);
    }

    return result.data;
  },
});
