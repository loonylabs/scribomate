/**
 * Section Wizard Route Factory (Initiate-only)
 *
 * Produces LLM-Job-Orchestrator-backed `/initiate` routes for section-wizard
 * endpoints. The legacy synchronous `createSectionWizardRoute` was removed
 * after all section-wizard routes migrated to the orchestrator pattern.
 *
 * @example
 * // src/app/api/ai/section-wizard/beats/initiate/route.ts
 * export const POST = createSectionWizardInitiateRoute({
 *   routeName: 'beats',
 *   actionName: 'generate-beats',
 *   useCase: createSectionBeatsUseCase,
 *   bodySchema: beatsRequestSchema,
 *   module: 'Section Creator',
 *   action: 'Section Beats Create',
 *   getUseCaseParams: (body, resolvedBookLanguage) => ({ ... }),
 *   getResponseData: (result) => ({ ... }),
 * });
 */

import { z } from 'zod';
import { resolveBookLanguage } from './validation';
import { resolveTemperature } from './temperature';
import type { UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ReasoningEffort, TemperaturePreset } from '@/shared/types/model-config.types';
import type { UsageModule, UsageAction } from '@/shared/types/usage-context.types';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';
import type { LLMCallResult, DomainPersistenceFn } from '@/lib/services/jobs/types';

/**
 * Standard body fields available in all Section Wizard requests
 */
export interface SectionWizardRequestBody {
  model?: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
  bookLanguage?: string;
  scribomateBookData?: {
    book?: { id?: string; bookLanguage?: string };
    bookId?: string;
  };
  sectionContext?: unknown;
  currentSectionIndex?: number;
  // Allow any additional fields
  [key: string]: unknown;
}

/**
 * Parameters passed to UseCase execute method
 */
export interface SectionWizardUseCaseParams {
  prompt: string | object;
  model: string;
  temperature?: number;
  reasoningEffort?: ReasoningEffort;
  bookLanguage: Locale;
  scribomateBookData?: unknown;
  [key: string]: unknown;
}

/**
 * Validation rule for required fields
 *
 * @deprecated Legacy hand-rolled validator from the removed `createSectionWizardRoute`
 *   factory. Kept on `SectionWizardRouteConfig.requiredFields` purely for type
 *   compatibility — the Initiate factory always uses Zod via `bodySchema`.
 */
export interface ValidationRule {
  /** Field name to check in body */
  field: string;
  /** Custom error message (defaults to "${field} is required") */
  message?: string;
}

/**
 * Configuration for creating a section wizard route
 */
export interface SectionWizardRouteConfig {
  /** Short name for logging (e.g., 'beats', 'summary', 'drafts') */
  routeName: string;

  /** Action name for quota tracking (e.g., 'generate-beats') */
  actionName: UseCase;

  /**
   * The use case to execute
   */
  useCase: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    execute: (params: any) => Promise<any>;
  };

  /**
   * Optional Zod schema for request body validation.
   * The Initiate factory requires this — passing it is mandatory in practice.
   */
  bodySchema?: z.ZodSchema;

  /**
   * Optional array of required fields with custom error messages.
   * @deprecated Legacy field — Initiate factory uses Zod via bodySchema.
   */
  requiredFields?: ValidationRule[];

  /**
   * Extract parameters for the UseCase from the request body
   * Note: model, temperature, bookLanguage, and scribomateBookData are added automatically by the factory
   */
  getUseCaseParams: (
    body: SectionWizardRequestBody,
    resolvedBookLanguage: Locale
  ) => Omit<SectionWizardUseCaseParams, 'model' | 'bookLanguage' | 'temperature' | 'scribomateBookData'>;

  /**
   * Map UseCase result to response data
   * Should return the route-specific fields (without model, tokens, quotaInfo)
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getResponseData: (result: any) => Record<string, unknown>;

  /**
   * Optional: Additional metadata for logging
   */
  getLogMetadata?: (body: SectionWizardRequestBody) => Record<string, unknown>;

  /** Business module for usage logging */
  module?: UsageModule | ((body: SectionWizardRequestBody) => UsageModule);

  /** Business action for usage logging */
  action?: UsageAction;

  /**
   * Optional: Callback executed after successful operation
   * Useful for tracking analytics, etc.
   *
   * @deprecated Legacy hook — Initiate factory does not invoke this; fold any
   *   side-effect into `domainPersistence` so it runs inside the worker.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onSuccess?: (userId: string, body: SectionWizardRequestBody, result: any) => void;
}

// =============================================================================
// Initiate variant of the Section-Wizard Route Factory
// =============================================================================
//
// LLM-Job-Orchestrator-backed factory for `/initiate` routes. Same config shape
// as the (removed) legacy factory.
//
// Default `domainPersistence` returns `getResponseData(result)` (no-op DB-side
// — UseCases that already persist into cnt_book_sections.translations[locale]
// inside .execute() keep doing so). For routes that should persist FROM the
// orchestrator instead, override via the optional `domainPersistence` callback.
// =============================================================================

export interface SectionWizardInitiateRouteConfig extends SectionWizardRouteConfig {
  /** Optional domain-persistence override. Default: returns the response data. */
  domainPersistence?: DomainPersistenceFn<unknown, Record<string, unknown>>;
}

export function createSectionWizardInitiateRoute(config: SectionWizardInitiateRouteConfig) {
  const { useCase, actionName, bodySchema, module, action, getUseCaseParams, getResponseData } = config;

  if (!bodySchema) {
    throw new Error(
      `[createSectionWizardInitiateRoute:${config.routeName}] bodySchema is required (LLMJobOrchestrator validates input via Zod).`
    );
  }
  if (typeof module !== 'string') {
    throw new Error(
      `[createSectionWizardInitiateRoute:${config.routeName}] module must be a string (function-style is legacy-only).`
    );
  }
  if (!action) {
    throw new Error(
      `[createSectionWizardInitiateRoute:${config.routeName}] action is required.`
    );
  }

  type Input = z.infer<typeof bodySchema>;
  type Result = Record<string, unknown>;

  return createLLMJobRoute<Input, Result>({
    useCase: actionName,
    module,
    action,
    endpoint: `/api/ai/section-wizard/${config.routeName}/initiate`,
    requestSchema: bodySchema,

    executeLLMCall: async (input): Promise<LLMCallResult<Result>> => {
      const body = input as SectionWizardRequestBody;
      const serviceClient = createJobServiceClient();
      const resolvedModel = body.model ?? '';
      const temperature = resolvedModel
        ? await resolveTemperature(serviceClient, resolvedModel, body.temperaturePreset)
        : undefined;
      const resolvedBookLanguage = resolveBookLanguage(
        body.bookLanguage,
        body.scribomateBookData?.book?.bookLanguage
      );

      const useCaseParams = getUseCaseParams(body, resolvedBookLanguage);
      const fullParams = {
        ...useCaseParams,
        model: resolvedModel,
        temperature,
        reasoningEffort: body.reasoningEffort,
        bookLanguage: resolvedBookLanguage,
        scribomateBookData: body.scribomateBookData,
      };

      const useCaseResult = await useCase.execute(fullParams);

      const r = useCaseResult as typeof useCaseResult & {
        provider?: string;
        reasoningTokens?: number;
        cacheReadTokens?: number;
        costDollars?: number;
      };

      const responseData = getResponseData(useCaseResult);

      return {
        data: responseData as Result,
        model: useCaseResult.model ?? resolvedModel,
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
