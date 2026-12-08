/**
 * POST /api/ai/genre/create/initiate
 *
 * Generate-genre via the LLMJobOrchestrator pattern.
 *
 * Flow:
 *   1. Auth + Validate body (bookCreatorRequestSchema)
 *   2. Idempotency-check (60s window via prompt_hash)
 *   3. Atomic create_llm_job_with_reservation (INSERT job + reserve credits)
 *   4. Return jobId immediately (status=pending)
 *   5. Background worker calls createGenreUseCase, commits credits, marks completed
 *
 * Domain-Persistence: genre is transient (the user picks one later, then it
 * lands in book_data via a separate save). We just return result.data — the
 * suggestions are stored in `sys_jobs_llm.result_data` and consumed via
 * realtime by `useGenerateGenre`.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createGenreUseCase } from '@/usecases/ai-usecases/book-creator';
import { resolveTemperature } from '@/lib/api/temperature';
import { resolveBookLanguage } from '@/lib/api/validation';
import type { z } from 'zod';

type GenreInput = z.infer<typeof bookCreatorRequestSchema>;

export const POST = createLLMJobRoute<
  GenreInput,
  { genres: unknown[] }
>({
  useCase: 'generate-genre',
  module: 'Book Creator',
  action: 'Genre Create',
  endpoint: '/api/ai/genre/create/initiate',
  requestSchema: bookCreatorRequestSchema,

  executeLLMCall: async (input, _jobId, _userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, input.model, input.temperaturePreset);
    const resolvedBookLanguage = resolveBookLanguage(
      input.bookLanguage,
      input.scribomateBookData?.book?.bookLanguage
    );

    const result = await createGenreUseCase.execute({
      prompt: input.userInstruction,
      model: input.model,
      temperature,
      reasoningEffort: input.reasoningEffort,
      scribomateBookData: input.scribomateBookData,
      bookLanguage: resolvedBookLanguage,
    });

    // Some BaseAIResult fields (provider/reasoningTokens/cacheReadTokens) are
    // populated at runtime by llm-middleware but not declared on the static
    // type — cast through a structural type to read them defensively.
    const r = result as typeof result & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
    };

    return {
      data: { genres: result.genres },
      model: result.model,
      provider: r.provider ?? 'unknown',
      inputTokens: result.inputTokens ?? 0,
      outputTokens: result.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: result.costDollars ?? 0,
    };
  },

  // Genre is transient — UI persists the user's pick separately into book_data.
  // We just hand the LLM result back through to be stored in sys_jobs_llm.result_data.
  domainPersistence: async (result) => result.data,
});
