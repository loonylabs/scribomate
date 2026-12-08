/**
 * POST /api/ai/seo/series/generate/initiate (R42 / lj07)
 *
 * R42 migration of `seo/series/generate`. Worker loads series + episodes,
 * runs the LLM, persists the SEO block into series_data.seo.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { generateSeriesSeoSchema } from '@/lib/api/schemas/seo.schema';
import { generateSeriesSeoUseCase } from '@/usecases/ai-usecases/seo';
import type { Locale } from '@/lib/ai/schemas/types';
import type { SeriesRow, SeriesEpisodeRow, EpisodeData, SeriesData } from '@/types/series.types';
import type { Json } from '@/lib/supabase/database.types';
import type { z } from 'zod';

type Input = z.infer<typeof generateSeriesSeoSchema>;
type Result = { seo: unknown };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'generate-series-seo-metadata',
  module: 'Book Creator',
  action: 'SEO Generate',
  endpoint: '/api/ai/seo/series/generate/initiate',
  requestSchema: generateSeriesSeoSchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const { seriesId, model } = input;

    const { data: series, error: seriesError } = await serviceClient
      .from('cnt_series')
      .select('id, user_id, title, description, series_data')
      .eq('id', seriesId)
      .eq('user_id', userId)
      .single() as { data: SeriesRow | null; error: unknown };

    if (seriesError || !series) {
      throw new Error('Series not found');
    }

    const seriesData = (series.series_data as SeriesData) || {};

    const { data: episodes } = await serviceClient
      .from('cnt_series_episodes')
      .select('episode_number, title, episode_data')
      .eq('series_id', seriesId)
      .order('episode_number', { ascending: true }) as {
        data: Array<Pick<SeriesEpisodeRow, 'episode_number' | 'title' | 'episode_data'>> | null;
      };

    const episodeContext = episodes?.map((ep) => ({
      number: ep.episode_number,
      title: ep.title,
      summary: (ep.episode_data as EpisodeData | null)?.bookSummary,
    })) || [];

    const locale: Locale = 'de';

    const result = await generateSeriesSeoUseCase.execute({
      prompt: {
        seriesTitle: series.title,
        seriesDescription: series.description || undefined,
        genre: seriesData.genre?.name,
        setting: seriesData.setting?.name,
        audience: seriesData.audience?.name,
        bookType: seriesData.bookType,
        mainPlot: seriesData.mainPlot,
        episodeCount: episodeContext.length,
        episodes: episodeContext.length > 0 ? episodeContext : undefined,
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
    const { data: series } = await (supabase
      .from('cnt_series')
      .select('series_data')
      .eq('id', input.seriesId)
      .eq('user_id', userId)
      .single() as unknown as Promise<{ data: { series_data: SeriesData | null } | null; error: unknown }>);

    const seriesData = (series?.series_data as SeriesData) || {};
    const updatedSeriesData: SeriesData = { ...seriesData, seo: result.data.seo as SeriesData['seo'] };
    await supabase
      .from('cnt_series')
      .update({
        series_data: updatedSeriesData as unknown as Json,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.seriesId);
    return result.data;
  },
});
