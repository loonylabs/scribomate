/**
 * Book Creator Route Factory (Initiate-only)
 *
 * Produces LLM-Job-Orchestrator-backed `/initiate` routes for book-creator
 * entity endpoints. The legacy synchronous `/create` factory was removed
 * after all book-creator routes migrated to the `/initiate` orchestrator
 * pattern.
 *
 * @example
 * // src/app/api/ai/character/create/initiate/route.ts
 * export const POST = createBookCreatorInitiateRoute({
 *   routeName: 'character',
 *   useCase: createCharacterUseCase,
 *   actionName: 'generate-character',
 *   resultKey: 'characters',
 *   bodySchema: bookCreatorRequestSchema,
 *   module: 'Book Creator',
 *   action: 'Character Create',
 * });
 */

import { z } from 'zod';
import { resolveBookLanguage } from './validation';
import { resolveTemperature } from './temperature';
import type { UseCase } from '@/shared/config/usecase.config';
import type { ReasoningEffort, TemperaturePreset } from '@/shared/types/model-config.types';
import type { UsageModule, UsageAction } from '@/shared/types/usage-context.types';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';
import type { LLMCallResult, DomainPersistenceFn } from '@/lib/services/jobs/types';

/**
 * Configuration for creating a book creator route
 */
export interface BookCreatorRouteConfig {
  /** Short name for logging (e.g., 'genre', 'character') */
  routeName: string;

  /**
   * The use case to execute.
   * Uses Record<string, unknown> to accommodate different result types from various UseCases
   * while maintaining runtime type safety through the resultKey accessor.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  useCase: {
    execute: (params: BookCreatorExecuteParams) => Promise<any>;
  };

  /** Action name for quota tracking (e.g., 'generate-genre') */
  actionName: UseCase;

  /** Key in the result object containing the generated entities (e.g., 'genres', 'characters') */
  resultKey: string;

  /**
   * Optional Zod schema for request body validation.
   * When provided, the body is validated against this schema before processing.
   */
  bodySchema?: z.ZodSchema;

  /** Business module for usage logging (e.g. 'Book Creator') */
  module?: UsageModule | ((body: RequestBody) => UsageModule);

  /** Business action for usage logging (e.g. 'Character Create') */
  action?: UsageAction;
}

interface BookCreatorExecuteParams {
  prompt: string;
  model: string;
  temperature?: number;
  reasoningEffort?: ReasoningEffort;
  scribomateBookData?: unknown;
  bookLanguage: 'de' | 'en';
}

interface RequestBody {
  userInstruction?: string;
  model?: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
  scribomateBookData?: {
    book?: { id?: string; bookLanguage?: string };
    bookId?: string;
    bookType?: string;
  };
  bookLanguage?: string;
}

// =============================================================================
// Initiate variant of the BookCreator Route Factory
// =============================================================================
//
// The LLM-Job-Orchestrator-backed factory used by every `/initiate` route in
// the book-creator domain. Per-route `/initiate/route.ts` is just two lines:
//
//   export const POST = createBookCreatorInitiateRoute({
//     routeName: 'character',
//     useCase: createCharacterUseCase,
//     actionName: 'generate-character',
//     resultKey: 'characters',
//     bodySchema: bookCreatorRequestSchema,
//     module: 'Book Creator',
//     action: 'Character Create',
//   });
//
// This factory:
//   - resolves temperature + bookLanguage automatically
//   - reads provider/reasoningTokens/cacheReadTokens defensively from the
//     UseCase result (llm-middleware fills them at runtime even though
//     the static type doesn't declare them)
//   - returns just `result.data` from `domainPersistence` by default —
//     callers can override per-route for entities that DO write to a
//     domain table on completion
// =============================================================================

/**
 * Optional override for routes that need to persist results to a domain
 * table (e.g. cnt_book_sections). Default behavior is no-op (return the
 * LLM result as-is).
 */
export type BookCreatorDomainPersistence<TInput, TResult> = DomainPersistenceFn<TInput, TResult>;

export interface BookCreatorInitiateRouteConfig extends BookCreatorRouteConfig {
  /** Optional domain-persistence callback. Default: returns result.data. */
  domainPersistence?: BookCreatorDomainPersistence<unknown, Record<string, unknown>>;
}

export function createBookCreatorInitiateRoute(config: BookCreatorInitiateRouteConfig) {
  const { useCase, actionName, resultKey, bodySchema, module, action } = config;

  if (!bodySchema) {
    throw new Error(
      `[createBookCreatorInitiateRoute:${config.routeName}] bodySchema is required (the LLMJobOrchestrator validates input via Zod).`
    );
  }
  if (typeof module !== 'string') {
    throw new Error(
      `[createBookCreatorInitiateRoute:${config.routeName}] module must be a string (function-style module is legacy-only).`
    );
  }
  if (!action) {
    throw new Error(
      `[createBookCreatorInitiateRoute:${config.routeName}] action is required.`
    );
  }

  type Input = z.infer<typeof bodySchema>;
  type Result = Record<string, unknown>;

  return createLLMJobRoute<Input, Result>({
    useCase: actionName,
    module,
    action,
    endpoint: `/api/ai/${config.routeName}/create/initiate`,
    requestSchema: bodySchema,

    executeLLMCall: async (input): Promise<LLMCallResult<Result>> => {
      const body = input as RequestBody;
      const serviceClient = createJobServiceClient();
      const temperature = body.model
        ? await resolveTemperature(serviceClient, body.model, body.temperaturePreset)
        : undefined;
      const resolvedBookLanguage = resolveBookLanguage(
        body.bookLanguage,
        body.scribomateBookData?.book?.bookLanguage
      );

      const useCaseResult = await useCase.execute({
        prompt: body.userInstruction ?? '',
        model: body.model ?? '',
        temperature,
        reasoningEffort: body.reasoningEffort,
        scribomateBookData: body.scribomateBookData,
        bookLanguage: resolvedBookLanguage,
      });

      // llm-middleware fills these at runtime — read defensively
      const r = useCaseResult as typeof useCaseResult & {
        provider?: string;
        reasoningTokens?: number;
        cacheReadTokens?: number;
        costDollars?: number;
      };

      return {
        data: { [resultKey]: useCaseResult[resultKey] } as Result,
        model: useCaseResult.model,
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
