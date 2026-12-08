/**
 * ScribomateBaseAIUseCase
 *
 * Scribomate-specific extension of BaseAIUseCase from llm-middleware.
 * Adds domain-specific helpers and dynamic model/provider selection from database.
 *
 * Ported from Express backend with import paths adjusted for Next.js.
 */
import {
  BaseAIUseCase as LibraryBaseAIUseCase,
  BaseAIRequest as LibraryBaseAIRequest,
  BaseAIResult,
  LLMProvider,
  ModelParameterOverrides,
  ValidatedLLMModelConfig,
} from '@loonylabs/llm-middleware';
import type { ReasoningEffort, TemperaturePreset } from '@/shared/types/model-config.types';
import { TEMPERATURE_PRESETS } from '@/shared/types/model-config.types';
import { ModelConfigKey, getModelConfig } from '@/shared/config/models.config';
import { type UseCase, getDefaultTemperatureForUseCase, getDefaultReasoningEffortForUseCase } from '@/shared/config/model-availability.config';
import { getExactTemperatureForUseCase, getMaxTokensForUseCase } from '@/shared/config/usecase.config';
import { logger } from '@/lib/logging';
import { ensureLLMRegionRotationInitialized } from '@/lib/llm/initLLMRegionRotation';
import { getModelConfigCached, getCostCalculatorCached } from '@/lib/quota/model-config-cache';
import type { ModelCost } from '@/services/quota/model-config.service';
import { BookType, isValidBookType } from '@/shared/config/book-types.config';
import { BookContextRequestParser } from '@/shared/utils/request-parser/BookContextRequestParser';

/**
 * Extended result properties added by ScribomateBaseAIUseCase.execute()
 * These are Scribomate-specific fields not present in the library's BaseAIResult.
 */
export interface ScribomateResultExtensions {
  provider?: string;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  /** Tokens served from LLM cache (Gemini implicit / Anthropic explicit) */
  cacheReadTokens?: number;
  providerCostUsd?: number;
  costDollars?: number;
}

/**
 * Extended usage with reasoning tokens (not in library type)
 */
interface ExtendedUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  estimatedCostUsd?: number;
  costUsd?: number;
  reasoningTokens?: number;
  cacheMetadata?: {
    cacheCreationTokens?: number;
    cacheReadTokens?: number;
  };
}

/**
 * Scribomate book data structure passed from frontend
 */
export interface ScribomateBookData {
  book?: {
    bookType?: BookType;
    [key: string]: unknown;
  };
  whiteboard?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Extended BaseAIRequest with Scribomate-specific fields.
 * All AI use-case request interfaces should extend this.
 *
 * Note: prompt is made optional because ScribomateBaseAIUseCase.execute()
 * automatically adds it from the request if missing.
 */
export interface BaseAIRequest<TPrompt = string> extends Omit<LibraryBaseAIRequest<TPrompt>, 'prompt'> {
  /** Prompt data - optional because execute() auto-populates from request */
  prompt?: TPrompt;
  /** Model to use for this request (resolved from database) */
  model?: string;
  /** Provider override (usually resolved automatically from model) */
  provider?: LLMProvider;
  /** Temperature for AI response creativity (0.0-2.0, default 0.7) */
  temperature?: number;
  /** Reasoning effort for AI thinking strength (none/low/medium/high) */
  reasoningEffort?: ReasoningEffort;
  /** Scribomate book context data */
  scribomateBookData?: ScribomateBookData;
}

/**
 * Scribomate-specific extension of BaseAIUseCase
 * Adds domain-specific helpers like wizard context enrichment
 * AND dynamic model/provider selection based on request parameters
 *
 * Note: We use 'any' for TRequest in LibraryBaseAIUseCase to allow optional prompt field.
 * The execute() method handles adding prompt if missing.
 */
export abstract class ScribomateBaseAIUseCase<
  TPrompt = string,
  TRequest extends BaseAIRequest<TPrompt> = BaseAIRequest<TPrompt>,
  TResult extends BaseAIResult = BaseAIResult
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
> extends LibraryBaseAIUseCase<TPrompt, any, TResult> {

  /**
   * UseCase identifier — set by subclasses to enable automatic config lookup
   * for maxTokens, temperature, and reasoning effort defaults.
   */
  readonly useCase?: UseCase;

  /**
   * Runtime model/config selection - set by execute() from request
   */
  private _requestedModel?: string;
  private _requestedProvider?: LLMProvider;
  private _requestedTemperature?: number;
  private _requestedReasoningEffort?: ReasoningEffort;
  private _requestedRegion?: string;
  private _modelSupportsReasoning = false;
  // Note: per-model safety clamps (reasoning-effort floor + temperature ceiling for
  // fragile models like GLM-5.1) now live in @loonylabs/llm-middleware ≥2.31.0
  // (MODEL_SAFETY_PROFILES, enforced centrally in LLMService) — no longer duplicated
  // here. See docs/INCEPTRON.md in the middleware repo.

  /**
   * Default model configuration key for Scribomate
   */
  protected static readonly DEFAULT_MODEL_CONFIG_KEY: ModelConfigKey = 'VERTEX_DEFAULT';

  /**
   * Get the model configuration key to use for this specific use case
   */
  protected get modelConfigKey(): ModelConfigKey {
    return (this.constructor as typeof ScribomateBaseAIUseCase).DEFAULT_MODEL_CONFIG_KEY;
  }

  /**
   * Inject maxTokens from central EXEC_CONFIG so direct ScribomateBaseAIUseCase
   * subclasses (whiteboard, super-pipeline, compression, etc.) don't need to
   * override this themselves. Entity-Creator / Illustration / Book-Creator /
   * Section-Creator bases override this further to read from their domain configs.
   *
   * Without this override, subclasses whose own overrides were removed (in
   * favour of the central config) would silently regress to the library's
   * modelConfig default.
   */
  protected getParameterOverrides(): ModelParameterOverrides {
    if (this.useCase) {
      return { maxTokens: getMaxTokensForUseCase(this.useCase) };
    }
    return {};
  }

  /**
   * Override execute to handle Scribomate-specific request formats
   * AND dynamic model/provider/temperature selection from request
   */
  public async execute(request: TRequest): Promise<TResult> {
    // Ensure Vertex AI region rotation is configured (lazy, runs once)
    await ensureLLMRegionRotationInitialized();

    // Store requested config for dynamic selection
    this._requestedModel = request.model;
    this._requestedTemperature = request.temperature;
    this._requestedReasoningEffort = request.reasoningEffort;

    // Fallback to usecase.config.ts defaults when request doesn't specify values.
    // Priority: caller value > exactTemperature (system-deterministic invariant) > preset fallback.
    if (this.useCase) {
      if (this._requestedTemperature === undefined) {
        const exact = getExactTemperatureForUseCase(this.useCase);
        if (exact !== undefined) {
          this._requestedTemperature = exact;
        } else {
          const preset: TemperaturePreset = getDefaultTemperatureForUseCase(this.useCase);
          this._requestedTemperature = TEMPERATURE_PRESETS[preset].value;
        }
      }
      if (this._requestedReasoningEffort === undefined) {
        this._requestedReasoningEffort = getDefaultReasoningEffortForUseCase(this.useCase);
      }
    }

    // Resolve provider + region + reasoning capability from DB cache (Source of Truth).
    // Always resolve when a model is specified, even if caller sets provider explicitly —
    // we need the reasoning capability flag for the plumbing below.
    if (this._requestedModel) {
      const resolved = await this.resolveModelMetadataFromCache(this._requestedModel);
      this._requestedProvider = request.provider ?? resolved.provider;
      this._requestedRegion = resolved.region;
      this._modelSupportsReasoning = resolved.supportsReasoning;
    } else {
      this._requestedProvider = request.provider;
      this._modelSupportsReasoning = false;
    }

    // If request doesn't have a prompt field, add it
    let finalRequest = request;
    const promptValue = request.prompt;
    const hasValidPrompt = promptValue !== undefined && promptValue !== null && promptValue !== '';
    if (!hasValidPrompt) {
      finalRequest = {
        ...request,
        prompt: request as unknown as TPrompt
      } as TRequest;
    }

    // Inject UseCase-configured defaults into finalRequest so the library sees them.
    // Library reads request.reasoningEffort/request.temperature directly (base-ai.usecase.js:159-160).
    // Note: Bedrock's Converse temperature/topP cap (≤1.0) is enforced provider-side
    // in @loonylabs/llm-middleware ≥2.29.2 (BedrockProvider clamps + warns).
    finalRequest = this.mergeUseCaseDefaults(finalRequest);

    // Per-model safety clamps (reasoning floor / temperature ceiling) are applied
    // downstream by @loonylabs/llm-middleware's LLMService (MODEL_SAFETY_PROFILES).

    // Get result from the library
    const result = await super.execute(finalRequest);

    // Cast result to allow setting Scribomate-specific extension fields
    const ext = result as TResult & ScribomateResultExtensions;
    const usage = result.usage as ExtendedUsage | undefined;

    // CRITICAL: Ensure model field is set correctly
    if (this._requestedModel) {
      result.model = this._requestedModel;
    } else if (!result.model) {
      result.model = this.modelConfig.name;
    }

    // Ensure provider is set
    if (!ext.provider) {
      const resolvedProvider = this.getProvider();
      ext.provider = resolvedProvider.toLowerCase();
    }

    // Extract tokens and provider cost from llm-middleware response
    if (usage?.inputTokens !== undefined) {
      ext.inputTokens = usage.inputTokens;
    }
    if (usage?.outputTokens !== undefined) {
      ext.outputTokens = usage.outputTokens;
    }
    // Extract reasoning tokens (Gemini thoughtsTokenCount, Claude extended thinking, etc.)
    // These are billed at output token rate - extraction enables separate tracking + billing
    if (usage?.reasoningTokens !== undefined) {
      ext.reasoningTokens = usage.reasoningTokens;
    }
    if (usage?.costUsd !== undefined) {
      ext.providerCostUsd = usage.costUsd;
    }
    // Extract cache tokens from llm-middleware cacheMetadata (Gemini implicit / Anthropic explicit)
    if (usage?.cacheMetadata?.cacheReadTokens !== undefined && usage.cacheMetadata.cacheReadTokens > 0) {
      ext.cacheReadTokens = usage.cacheMetadata.cacheReadTokens;
    }

    // Calculate cost from real tokens
    // IMPORTANT: Reasoning tokens are billed at output token rate (Google Gemini pricing model)
    // Cost formula: (inputTokens × inputPrice) + ((outputTokens + reasoningTokens) × outputPrice)
    if (ext.costDollars === undefined && usage) {
      try {
        // Use cached service that auto-initializes if needed
        const costCalculator = await getCostCalculatorCached();
        const inputTokens = usage.inputTokens;
        const outputTokens = usage.outputTokens;
        const reasoningTokens = usage.reasoningTokens ?? 0;
        // Add reasoning tokens to output tokens for billing (same price tier)
        const billableOutputTokens = (outputTokens ?? 0) + reasoningTokens;

        if (
          result.model &&
          inputTokens !== undefined &&
          (inputTokens > 0 || billableOutputTokens > 0)
        ) {
          const costBreakdown = await costCalculator.calculateLLMCost(
            result.model,
            inputTokens,
            billableOutputTokens
          );
          ext.costDollars = costBreakdown.totalCostDollars;
        } else {
          ext.costDollars = 0;
        }
      } catch (error) {
        logger.error('Failed to calculate cost in ScribomateBaseAIUseCase', {
          context: this.constructor.name,
          metadata: {
            model: result.model,
            error: error instanceof Error ? error.message : 'Unknown error'
          }
        });
        ext.costDollars = 0;
      }
    }

    return result;
  }

  /**
   * Override formatUserMessage to follow library pattern
   * Handles Scribomate-specific request formats
   */
  protected formatUserMessage(prompt: any): string {
    // If it's already a string, pass through
    if (typeof prompt === 'string') {
      return prompt;
    }

    // Use static import - no circular dependencies exist
    return BookContextRequestParser.parseRequest(prompt);
  }

  /**
   * Helper method to enrich request with wizard context
   */
  protected enrichRequestWithWizardContext(
    request: any,
    wizardContext: {
      draft?: any;
      feedback?: any;
      polish?: any;
    }
  ): any {
    return {
      ...request,
      prompt: {
        ...(typeof request?.prompt === 'object' ? request.prompt : {}),
        bookContext: {
          ...((typeof request?.prompt === 'object' && request.prompt !== null ? (request.prompt as Record<string, unknown>).bookContext : undefined) as Record<string, unknown> | undefined) || {},
          ...(wizardContext.draft ? { currentDraft: wizardContext.draft } : {}),
          ...(wizardContext.feedback ? { reflectionFeedback: wizardContext.feedback } : {}),
          ...(wizardContext.polish ? { currentPolish: wizardContext.polish } : {})
        }
      }
    };
  }

  /**
   * Extract BookType from request for dynamic system message generation.
   */
  protected extractBookType(request?: TRequest): BookType | undefined {
    if (!request) return undefined;

    // Request shape varies across use cases; use Record to traverse dynamic paths
    const req = request as unknown as Record<string, Record<string, unknown> | undefined>;
    const prompt = req.prompt as Record<string, Record<string, unknown> | undefined> | undefined;

    const possiblePaths = [
      request.scribomateBookData?.book?.bookType,
      (prompt?.scribomateBookData as ScribomateBookData | undefined)?.book?.bookType,
      (req.bookContext as Record<string, unknown> | undefined)?.bookType,
      (prompt?.bookContext as Record<string, unknown> | undefined)?.bookType,
      req.bookType,
      prompt?.bookType,
    ];

    for (const value of possiblePaths) {
      if (value && typeof value === 'string' && isValidBookType(value)) {
        return value as BookType;
      }
    }

    return undefined;
  }

  /**
   * Override to set provider - uses dynamic resolution
   */
  protected getProvider(): LLMProvider {
    if (this._requestedProvider) {
      return this._requestedProvider;
    }

    // Fallback to Vertex AI
    return LLMProvider.VERTEX_AI;
  }

  /**
   * Merge UseCase-configured defaults (reasoningEffort, temperature) into the request.
   * Only injects when the caller omits the value — explicit caller values always win.
   * Reasoning is gated by model capability; temperature is unconditional (library fallback
   * handles models that ignore temperature).
   *
   * Extend here when adding new LLM params (top_p, cache_ttl, etc.).
   */
  private mergeUseCaseDefaults(request: TRequest): TRequest {
    let merged = request;
    if (
      merged.reasoningEffort === undefined &&
      this._requestedReasoningEffort !== undefined &&
      this._modelSupportsReasoning
    ) {
      merged = {
        ...merged,
        reasoningEffort: this._requestedReasoningEffort,
      } as TRequest;
    }
    if (
      merged.temperature === undefined &&
      this._requestedTemperature !== undefined
    ) {
      merged = {
        ...merged,
        temperature: this._requestedTemperature,
      } as TRequest;
    }
    return merged;
  }

  /**
   * Resolve LLM provider, region, and reasoning capability from database cache
   */
  protected async resolveModelMetadataFromCache(
    modelName: string
  ): Promise<{ provider: LLMProvider; region?: string; supportsReasoning: boolean }> {
    try {
      // Use cached service that auto-initializes if needed
      const modelConfigService = await getModelConfigCached();
      const modelCost = await modelConfigService.getModelCost(modelName);

      // Extract region + reasoning from capabilities (post-refactor: reasoning
      // moved from properties → capabilities as a technical capability).
      const capabilities = modelCost.capabilities as Record<string, unknown> | undefined;
      const region = capabilities?.region as string | undefined;
      const supportsReasoning = capabilities?.reasoning === true;

      return {
        provider: this.mapProviderStringToEnum(modelCost.provider),
        region,
        supportsReasoning,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to resolve model metadata from cache', {
        context: this.constructor.name,
        metadata: { modelName, error: errorMessage }
      });
      throw new Error(`Cannot resolve metadata for model '${modelName}': ${errorMessage}`);
    }
  }

  /**
   * Map provider string from DB to LLMProvider enum
   */
  protected mapProviderStringToEnum(provider: ModelCost['provider']): LLMProvider {
    switch (provider) {
      case 'anthropic':
        return LLMProvider.ANTHROPIC;
      case 'google':
        return LLMProvider.GOOGLE;
      case 'openai':
        return LLMProvider.OPENAI;
      case 'ollama':
        return LLMProvider.OLLAMA;
      case 'vertex':
        return LLMProvider.VERTEX_AI;
      case 'bedrock':
        return LLMProvider.BEDROCK;
      case 'requesty':
        return LLMProvider.REQUESTY;
      case 'inceptron':
        return LLMProvider.INCEPTRON;
      case 'azure':
        return LLMProvider.AZURE_OPENAI;
      default:
        throw new Error(`Unknown provider: ${provider}`);
    }
  }

  /**
   * Override getModelConfigProvider to support dynamic model selection
   */
  protected override getModelConfigProvider(key: ModelConfigKey): ValidatedLLMModelConfig {
    if (this._requestedModel) {
      return this.createDynamicModelConfig(this._requestedModel);
    }

    return getModelConfig(key);
  }

  
  /**
   * Create a runtime model configuration from model name
   * Uses temperature from request if provided, otherwise defaults to 0.7
   */
  protected createDynamicModelConfig(modelName: string): ValidatedLLMModelConfig {
    const provider = this.getProvider();

    let baseUrl: string;
    let bearerToken: string | undefined;

    switch (provider) {
      case LLMProvider.ANTHROPIC:
        baseUrl = process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com/v1';
        bearerToken = process.env.ANTHROPIC_API_KEY;
        break;
      case LLMProvider.GOOGLE:
        baseUrl = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta';
        bearerToken = process.env.GEMINI_API_KEY;
        break;
      case LLMProvider.OPENAI:
        baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
        bearerToken = process.env.OPENAI_API_KEY;
        break;
      case LLMProvider.VERTEX_AI:
        // Vertex AI uses service account auth, no baseUrl/bearerToken needed
        // Region is passed via _requestedRegion from capabilities
        baseUrl = '';
        break;
      case LLMProvider.BEDROCK:
        // AWS Bedrock authenticates with a Bearer API key (no SigV4/SDK).
        // The library maps config.bearerToken → options.authToken and falls
        // back to process.env.BEDROCK_API_KEY when unset. Region is passed via
        // _requestedRegion from capabilities.region (e.g. 'eu-north-1') — EU
        // data residency depends on this being set on the cfg_models row.
        baseUrl = '';
        bearerToken = process.env.BEDROCK_API_KEY;
        break;
      case LLMProvider.REQUESTY:
        // Requesty.ai — OpenAI-compatible EU-routed aggregator (300+ models via
        // one key). The RequestyProvider hardcodes its EU base URL
        // (https://router.eu.requesty.ai/v1) and reads process.env.REQUESTY_API_KEY,
        // so no baseUrl is needed here. The model name carries the provider-prefixed
        // Requesty slug (e.g. 'openai/gpt-4.1', 'minimax/minimax-m2.7').
        baseUrl = '';
        bearerToken = process.env.REQUESTY_API_KEY;
        break;
      case LLMProvider.INCEPTRON:
        // Inceptron — OpenAI-compatible serverless inference (Inceptron AB, Lund/SE),
        // serving curated open-weight models (GLM-5.1, Kimi, DeepSeek, …) via Bearer
        // auth. The InceptronProvider defaults its base URL to
        // https://openrouter.inceptron.io/v1 and reads INCEPTRON_API_KEY itself, but
        // we pass baseUrl explicitly so INCEPTRON_BASE_URL overrides take effect.
        // The model name carries the Inceptron model ID (e.g. 'zai-org/GLM-5.1-FP8').
        // EU residency is per-model (GLM-5.1 = EU); reasoning_effort defaults to 'none'.
        baseUrl = process.env.INCEPTRON_BASE_URL || 'https://openrouter.inceptron.io/v1';
        bearerToken = process.env.INCEPTRON_API_KEY;
        break;
      case LLMProvider.AZURE_OPENAI:
        // Azure OpenAI / Foundry — own deployment. baseUrl = resource host
        // (AZURE_OPENAI_ENDPOINT), bearerToken → api-key header (AZURE_OPENAI_API_KEY).
        // model = deployment name. EU residency depends on the deployment's data zone.
        baseUrl = process.env.AZURE_OPENAI_ENDPOINT || '';
        bearerToken = process.env.AZURE_OPENAI_API_KEY;
        break;
      case LLMProvider.OLLAMA:
      default:
        baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
        break;
    }

    // Temperature flows through request.temperature (merged via mergeUseCaseDefaults).
    // modelConfig.temperature is a static default — the library picks up the
    // per-request value from finalRequest.temperature since llm-middleware 2.27.1.
    const config: ValidatedLLMModelConfig = {
      name: modelName,
      baseUrl,
      temperature: 0.7,
      ...(bearerToken && { bearerToken }),
      // Pass region for Vertex AI (from capabilities.region in DB)
      ...(this._requestedRegion && { region: this._requestedRegion })
    };

    return config;
  }
}

// Re-export types for convenience
export { LLMProvider } from '@loonylabs/llm-middleware';
export type { BaseAIResult } from '@loonylabs/llm-middleware';
// Note: BaseAIRequest is now exported from this file (extended with Scribomate fields)
