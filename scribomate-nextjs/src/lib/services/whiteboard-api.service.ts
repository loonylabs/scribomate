/**
 * Whiteboard API Service
 * Handles all whiteboard-related API calls
 *
 * All request interfaces extend BookAIRequestParams to ensure
 * consistent AI parameter handling (model, temperature, reasoningEffort).
 */

import { apiClient } from './api.client';
import { postViaJobPipeline } from './runLLMJob';
import type { Locale } from '@/lib/ai/schemas/types';
import type { TemperaturePreset, ReasoningEffort } from '@/shared/types/model-config.types';
import type { BookAIRequestParams } from '@/shared/types/ai-request.types';
import { BookType } from '@/shared/config/book-types.config';
import type { ConversationMessage, WhiteboardContext } from '@/shared/types/whiteboard.types';

/**
 * R42 / lj07 — bridge between the new sys_jobs_llm pipeline result
 * shape (`{ data, quotaInfo }`) and this service's legacy response
 * shapes (where `data` is the inner payload + a `quotaInfo` sibling).
 *
 * The `/initiate` routes return `result_data = { ...payload }` from the
 * worker. We unwrap that into the historical response, with `quotaInfo`
 * mapped onto the partial `QuotaInfo` shape. Legacy callers stay agnostic.
 */
function pipelineToLegacyResponse<T>(
  result: { data: T; quotaInfo: { creditsUsed?: number; costDollars?: number } },
): T & { quotaInfo: QuotaInfo } {
  return {
    ...(result.data as object),
    quotaInfo: {
      creditsUsed: result.quotaInfo.creditsUsed,
      costDollars: result.quotaInfo.costDollars,
    },
  } as T & { quotaInfo: QuotaInfo };
}

/* ========== Request/Response Types ========== */

/** QuotaInfo from backend QuotaAwareController */
export interface QuotaInfo {
  creditsUsed?: number;
  creditsRemaining?: number;
  costDollars?: number;
}

/**
 * Base request interface for whiteboard AI operations.
 * Extends BookAIRequestParams for consistent AI parameter handling.
 *
 * `bookId` (top-level) is the canonical billing/tracking field — the backend
 * extracts it for `sys_jobs_llm.book_id` + `bill_usage_logs.book_id`.
 *
 * `scribomateBookData.bookId` is the legacy nested form; backend keeps a
 * defensive fallback (see `extractBookId` helper) but new callers should
 * always set `bookId` top-level. The nested object remains for AI-context
 * fields (worldId, book.bookLanguage, …).
 */
export interface WhiteboardBaseRequest extends BookAIRequestParams {
  model: string;  // Model is required for all whiteboard operations
  bookId?: string;
  scribomateBookData?: { bookId: string };
}

export interface ExtractDNARequest extends WhiteboardBaseRequest {
  titles: string[];
}

export interface ExtractDNAResponse {
  tags: string[];
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
  quotaInfo?: QuotaInfo;  // Added by QuotaAwareController
}

export interface GenerateSeedRequest extends WhiteboardBaseRequest {
  selectedTags: string[];
}

export interface GenerateSeedResponse {
  seedIdea: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
  quotaInfo?: QuotaInfo;  // Added by QuotaAwareController
}

export interface GenerateWildIdeasRequest extends WhiteboardBaseRequest {
  constraint?: string;
}

export interface GenerateWildIdeasResponse {
  loglines: string[];
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
  quotaInfo?: QuotaInfo;  // Added by QuotaAwareController
}

/* ========== Phase 1: Adaptive Ideation Types ========== */

/** Request for adaptive ideation message */
export interface AdaptiveMessageRequest {
  userMessage: string;
  context: WhiteboardContext;
  conversationHistory: ConversationMessage[];
  model: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
  showTopicSwitch: boolean;
  bookId?: string;  // canonical (top-level) — drives sys_jobs_llm.book_id
  scribomateBookData?: { bookId: string };  // legacy fallback (see WhiteboardBaseRequest doc)
  bookLanguage?: Locale;
  bookType?: BookType;
  targetAgeGroup?: string;
}

/** Response from adaptive ideation endpoint */
export interface AdaptiveMessageResponse {
  assistantMessage: string;
  smartOptions: string[];
  readinessScore: number;
  inputTokens?: number;
  outputTokens?: number;
  model: string;
  provider?: string;
  quotaInfo?: QuotaInfo;
}

/* ========== API Service ========== */

class WhiteboardApiService {
  /**
   * Extract DNA tags from existing work titles
   * Phase 0 - Decomposition Entry
   */
  async extractDNA(request: ExtractDNARequest): Promise<ExtractDNAResponse> {
    const r = await postViaJobPipeline<ExtractDNAResponse>(
      '/api/whiteboard/extract-dna/initiate',
      request,
    );
    return pipelineToLegacyResponse(r);
  }

  /**
   * Generate seed idea from selected DNA tags
   * Phase 0 - Decomposition Entry
   */
  async generateSeedIdea(request: GenerateSeedRequest): Promise<GenerateSeedResponse> {
    const r = await postViaJobPipeline<GenerateSeedResponse>(
      '/api/whiteboard/generate-seed/initiate',
      request,
    );
    return pipelineToLegacyResponse(r);
  }

  /**
   * Generate 10 wild loglines with high-temperature AI
   * Phase 0 - Wild Ideas Entry
   */
  async generateWildIdeas(request: GenerateWildIdeasRequest): Promise<GenerateWildIdeasResponse> {
    const r = await postViaJobPipeline<GenerateWildIdeasResponse>(
      '/api/whiteboard/generate-wild-ideas/initiate',
      request,
    );
    return pipelineToLegacyResponse(r);
  }
}

export interface StartExtractionRequest {
  bookId: string;
  scribomateBookData?: { bookId: string };  // legacy form; backend prefers top-level bookId
}

export interface StartExtractionResponse {
  success: boolean;
  message?: string;
}

/**
 * Extracted prompts structure - matches backend ExtractedPrompts schema
 */
export interface ExtractedPrompts {
  genrePrompt?: string;
  worldLorePrompt?: string;
  settingPrompt?: string;
  audiencePrompt?: string;
  plotPrompt?: string;
  narrativePrompt?: string;
  stylePrompt?: string;
  characterPrompts?: string[];
  sectionPrompt?: string;
  suggestedTitle?: string;
}

export interface ExtractPromptsResponse {
  success: boolean;
  data?: {
    extractedPrompts: ExtractedPrompts;
    messagesProcessed?: number;
    inputTokens?: number;
    outputTokens?: number;
    costDollars?: number;
  };
  model?: string;
  quotaInfo?: QuotaInfo;
  error?: string;
}

class WhiteboardApiServiceExtended extends WhiteboardApiService {
  /**
   * Send adaptive ideation message
   * Phase 1 - Main conversation with AI persona
   */
  async sendAdaptiveMessage(request: AdaptiveMessageRequest): Promise<AdaptiveMessageResponse> {
    const r = await postViaJobPipeline<AdaptiveMessageResponse>(
      '/api/whiteboard/adaptive-message/initiate',
      request,
    );
    return pipelineToLegacyResponse(r);
  }

  /**
   * Start extraction - transition from phase1 to phase2
   * Backend route: POST /api/whiteboard/extract
   * (Not LLM — phase transition only — does not get a /initiate variant.)
   */
  async startExtraction(request: StartExtractionRequest): Promise<StartExtractionResponse> {
    const response = await apiClient.request<StartExtractionResponse>('/api/whiteboard/extract', {
      method: 'POST',
      body: JSON.stringify(request),
      requiresAuth: true,
    });
    return response;
  }

  /**
   * Extract prompts from conversation
   * Phase 2 - Extraction
   *
   * @param bookId - Book ID to extract prompts for
   * @param params - AI request parameters (model, temperaturePreset, reasoningEffort, bookLanguage)
   */
  async extractPrompts(
    bookId: string,
    params: BookAIRequestParams & { model: string }
  ): Promise<ExtractPromptsResponse> {
    const { model, temperaturePreset, reasoningEffort, bookLanguage } = params;
    const body = {
      bookId,
      scribomateBookData: { bookId },
      model,
      temperaturePreset,
      reasoningEffort,
      bookLanguage,
    };
    const r = await postViaJobPipeline<NonNullable<ExtractPromptsResponse['data']>>(
      '/api/whiteboard/extract-prompts/initiate',
      body,
    );
    return {
      success: true,
      data: r.data,
      model: params.model,
      quotaInfo: { creditsUsed: r.quotaInfo.creditsUsed, costDollars: r.quotaInfo.costDollars },
    };
  }
}

/* ========== Next Message Types ========== */

export interface NextMessageRequest {
  conversationHistory: ConversationMessage[];
  concept: string;
  model: string;
  bookLanguage?: Locale;
  bookType?: string;
  readinessScore?: number;
}

export interface NextMessageResponse {
  nextMessage: string;
  coveredTopics: string[];
  missingTopics: string[];
  nextGoal: string;
  quotaInfo?: QuotaInfo;
}

export const whiteboardApi = new WhiteboardApiService();

class WhiteboardApiServiceFull extends WhiteboardApiServiceExtended {
  /**
   * Generate the next strategic brainstorming message.
   * Used by the "Next Message" button in the ConversationArea.
   */
  async generateNextMessage(request: NextMessageRequest): Promise<NextMessageResponse> {
    const r = await postViaJobPipeline<NextMessageResponse>(
      '/api/whiteboard/next-message/initiate',
      request,
    );
    return pipelineToLegacyResponse(r);
  }
}

export const whiteboardApiService = new WhiteboardApiServiceFull();
