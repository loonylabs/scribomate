/**
 * POST /api/ai/cover/concept/initiate (R42 / lj07)
 *
 * R42 migration of `cover/concept`. Worker fetches book metadata, runs the
 * LLM, returns the coverConcept (no domain persistence — UI saves the
 * concept separately into book_data when the user accepts it).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { generateCoverConceptUseCase } from '@/usecases/ai-usecases/cover/GenerateCoverConceptUseCase';
import { generateCoverConceptRequestSchema } from '@/lib/api/schemas/cover.schemas';
import { resolveTemperature } from '@/lib/api/temperature';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { CoverConceptInput } from '@/lib/ai/prompts/illustration/cover-concept.prompts';
import type { z } from 'zod';

type Input = z.infer<typeof generateCoverConceptRequestSchema>;
type Result = {
  coverConcept: {
    coverPrompt: string;
    colorPalette: unknown;
    mood: string;
    composition: unknown;
    titlePlacement: unknown;
  };
};

function extractBookDetails(bookData: Record<string, unknown>): {
  genre: string;
  protagonistDescription?: string;
  settingDescription?: string;
  tone?: string;
} {
  const book = (bookData.book || {}) as Record<string, unknown>;
  const entities = (book.entities || {}) as Record<string, unknown>;
  const genre = (entities.genre as { name?: string })?.name || "Children's Book";
  const characters = (entities.characters || []) as Array<{ name?: string; description?: string }>;
  const protagonist = characters[0];
  const protagonistDescription = protagonist
    ? `${protagonist.name || 'Main character'}: ${protagonist.description || ''}`
    : undefined;
  const setting = entities.setting as { name?: string; description?: string } | undefined;
  const settingDescription = setting
    ? `${setting.name || ''}: ${setting.description || ''}`
    : undefined;
  const narrative = entities.narrative as { tone?: string } | undefined;
  const tone = narrative?.tone;
  return { genre, protagonistDescription, settingDescription, tone };
}

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'generate-cover-concept',
  module: 'Book Creator',
  action: 'Cover Concept Create',
  endpoint: '/api/ai/cover/concept/initiate',
  requestSchema: generateCoverConceptRequestSchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const model = input.model ?? (await resolveModelForUseCase('generate-cover-concept', undefined));
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    const { data: bookRow, error: bookError } = await serviceClient
      .from('cnt_books')
      .select('title, book_data')
      .eq('id', input.bookId)
      .eq('user_id', userId)
      .single();

    if (bookError || !bookRow) {
      throw new Error('Book not found or access denied');
    }

    const bookTitle = bookRow.title || 'Untitled Book';
    const bookData = (bookRow.book_data || {}) as Record<string, unknown>;
    const details = extractBookDetails(bookData);

    const promptInput: CoverConceptInput = {
      title: bookTitle,
      genre: details.genre,
      protagonistDescription: details.protagonistDescription,
      settingDescription: details.settingDescription,
      tone: details.tone,
      bookLanguage: input.bookLanguage || 'de',
    };

    const result = await generateCoverConceptUseCase.execute({
      prompt: promptInput,
      model,
      temperature,
      reasoningEffort: input.reasoningEffort,
      bookId: input.bookId,
      bookLanguage: input.bookLanguage || 'de',
    });

    const r = result as typeof result & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: {
        coverConcept: {
          coverPrompt: result.coverPrompt,
          colorPalette: result.colorPalette,
          mood: result.mood,
          composition: result.composition,
          titlePlacement: result.titlePlacement,
        },
      },
      model: result.model || model,
      provider: r.provider ?? 'unknown',
      inputTokens: result.inputTokens ?? 0,
      outputTokens: result.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result) => result.data,
});
