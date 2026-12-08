/**
 * Illustration Route Factory (R42 Initiate-only)
 *
 * Builds standardized `/initiate` API routes for illustration prompt
 * generation endpoints, routed through the LLMJobOrchestrator pipeline.
 *
 * @example
 *   // src/app/api/ai/illustration/extract-characters/initiate/route.ts
 *   export const POST = createIllustrationInitiateRoute({
 *     routeName: 'extract-characters',
 *     useCase: extractCharactersUnifiedUseCase,
 *     actionName: 'illustration-extract-characters',
 *     resultKey: 'characters',
 *     bodySchema: extractCharactersUnifiedRequestSchema,
 *     buildPrompt: (body) => ({ ...body }),
 *     module: 'Book Creator',
 *     action: 'Illustration Generate',
 *   });
 */

import { z } from 'zod';
import { resolveTemperature } from './temperature';
import { type UseCase } from '@/shared/config/model-availability.config';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { ReasoningEffort, TemperaturePreset } from '@/shared/types/model-config.types';
import type { UsageModule, UsageAction } from '@/shared/types/usage-context.types';
import { createLLMJobRoute } from './llm-job-route.factory';
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';
import type { LLMCallResult, DomainPersistenceFn } from '@/lib/services/jobs/types';

interface RequestBodyBase {
  model?: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
  bookId?: string;
  bookLanguage?: 'de' | 'en';
  /** Extraction mode for character extraction */
  mode?: 'protagonist-plus' | 'all-characters';
  /** Source workflow for character attribution */
  source?: 'mira-cards' | 'whiteboard' | 'book-creator';
}

export interface IllustrationInitiateRouteConfig<TBody extends RequestBodyBase, TPrompt, TResultKey extends string> {
  /** Short name for logging (e.g., 'extract-protagonist') */
  routeName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  useCase: any;
  /** Action name for quota tracking (e.g., 'illustration-extract-protagonist') */
  actionName: UseCase;
  /** Key in the result object containing the generated output */
  resultKey: TResultKey;
  /** Zod schema for request body validation */
  bodySchema: z.ZodSchema<TBody>;
  /** Function to build the prompt object from the validated request body. */
  buildPrompt: (body: TBody) => TPrompt;
  /**
   * Optional async hook that runs BEFORE `buildPrompt`. Use when the
   * prompt input needs server-side data the request body doesn't carry —
   * e.g. existing entities from the DB so the LLM can match against them
   * by name instead of inventing duplicates. Returns the (possibly
   * mutated) body that gets passed on to `buildPrompt`.
   */
  enrichBody?: (
    body: TBody,
    serviceClient: ReturnType<typeof createJobServiceClient>,
  ) => Promise<TBody>;
  /** Module label for billing UI (e.g., 'Book Creator', 'Whiteboard') */
  module: UsageModule;
  /** Action label for billing UI */
  action: UsageAction;
  /** Optional domain-persistence override. Default: returns the result object. */
  domainPersistence?: DomainPersistenceFn<TBody, Record<string, unknown>>;
}

export function createIllustrationInitiateRoute<
  TBody extends RequestBodyBase,
  TPrompt,
  TResultKey extends string
>(config: IllustrationInitiateRouteConfig<TBody, TPrompt, TResultKey>) {
  const { useCase, actionName, resultKey, bodySchema, buildPrompt, module, action, enrichBody } = config;

  type Result = Record<string, unknown>;

  return createLLMJobRoute<TBody, Result>({
    useCase: actionName,
    module,
    action,
    endpoint: `/api/ai/illustration/${config.routeName}/initiate`,
    requestSchema: bodySchema,

    executeLLMCall: async (input): Promise<LLMCallResult<Result>> => {
      const serviceClient = createJobServiceClient();
      // Optional pre-prompt enrichment — load DB-side context that the
      // request body doesn't carry (e.g. existing character entities so
      // the LLM matches by exact name instead of inventing duplicates).
      const body = enrichBody ? await enrichBody(input, serviceClient) : input;
      const resolvedModel = body.model || (await resolveModelForUseCase(actionName, undefined));
      const temperature = await resolveTemperature(serviceClient, resolvedModel, body.temperaturePreset);
      const prompt = buildPrompt(body);

      const useCaseResult = await useCase.execute({
        prompt,
        model: resolvedModel,
        temperature,
        reasoningEffort: body.reasoningEffort,
        bookId: body.bookId,
        bookLanguage: body.bookLanguage,
        mode: body.mode,
        source: body.source,
      });

      const r = useCaseResult as typeof useCaseResult & {
        provider?: string;
        reasoningTokens?: number;
        cacheReadTokens?: number;
        costDollars?: number;
      };

      return {
        data: {
          [resultKey]: useCaseResult[resultKey],
          model: useCaseResult.model || resolvedModel,
          thinking: useCaseResult.thinking,
        } as Result,
        model: useCaseResult.model || resolvedModel,
        provider: r.provider ?? 'unknown',
        inputTokens: useCaseResult.inputTokens ?? 0,
        outputTokens: useCaseResult.outputTokens ?? 0,
        reasoningTokens: r.reasoningTokens,
        cacheReadTokens: r.cacheReadTokens,
        costDollars: r.costDollars ?? 0,
      };
    },

    domainPersistence:
      config.domainPersistence ??
      (async (result: LLMCallResult<Result>) => result.data),
  });
}
