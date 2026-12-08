// src/lib/services/bookCreator.service.ts
/**
 * BookCreator API service for entity generation
 * Uses types from ScribomateBookData for consistency with storage
 *
 * @since Entity Schema Refactoring:
 * - Added worldId to BookContext for future RAG context
 * - Characters generated here will be saved to cnt_entities by the caller (useBookCreator)
 * - Sections generated here will be saved to cnt_book_sections by the caller
 */

import { apiClient } from './api.client';
import { API_ENDPOINTS } from '@/config/api.endpoints';
import { postViaJobPipeline } from './runLLMJob';
import type { TemperaturePreset, ReasoningEffort } from '@/shared/types/model-config.types';
import type {
  BookType,
  Genre,
  Setting,
  Audience,
  Plot,
  Narrative,
  Style,
  Character,
  Section,
} from '@/types/ScribomateBookData';
import type { WorldLore } from '@/types/world-lore.types';
import type { BookCreatorSeriesContext } from '@/shared/utils/FlatFormatter/presets/OtherEpisodesPreset';

// Re-export types for convenience
export type {
  BookType,
  Genre,
  Setting,
  Audience,
  Plot,
  Narrative,
  Style,
  Character,
  Section,
} from '@/types/ScribomateBookData';
export type { BookCreatorSeriesContext, OtherEpisodeContext } from '@/shared/utils/FlatFormatter/presets/OtherEpisodesPreset';

// Entity types supported by BookCreator
export type EntityType = 'genre' | 'worldLore' | 'setting' | 'audience' | 'plot' | 'narrative' | 'style' | 'character' | 'section';

// API Response structure - matches backend sendSuccessResponse format
export interface EntityGenerationResponse<T> {
  success: boolean;
  data: {
    // Entity-specific data (genres, settings, etc.) - keyed by RESPONSE_KEYS
    [key: string]: T[] | string | number | undefined;
    model?: string;
    generatedContent?: string;
    usedPrompt?: string;
    inputTokens?: number;
    outputTokens?: number;
  };
  message?: string;
  timestamp?: string;
  clientInfo?: {
    clientIP?: string;
    userAgent?: string;
  };
  quotaInfo?: {
    creditsUsed?: number;
    creditsRemaining?: number;
    costDollars?: number;
  };
}

// Book data structure for context
export interface BookContext {
  bookId?: string;
  worldId?: string;  // Entity Schema Refactoring: World ID for future RAG context
  bookType?: BookType;
  language?: 'de' | 'en';  // Book language for localized AI responses
  genre?: Genre;
  worldLore?: WorldLore;  // WorldLore for consistency across episodes
  seriesContext?: BookCreatorSeriesContext;  // Series context for episode consistency
  setting?: Setting;
  audience?: Audience;
  plot?: Plot;
  narrative?: Narrative;
  style?: Style;
  characters?: Character[];
  sections?: Section[];
}

// Request structure matching backend expectations
interface EntityGenerationRequest {
  scribomateBookData: {
    bookId?: string;
    worldId?: string;  // Entity Schema Refactoring: For future RAG context
    book: BookContext;
  };
  userInstruction: string;
  context: {
    entityType: EntityType;
    timestamp: string;
    requestId: string;
  };
  model?: string;
  temperaturePreset?: TemperaturePreset;  // AI temperature preset ('balanced', 'creative', 'wild')
  reasoningEffort?: ReasoningEffort;  // AI reasoning/thinking strength
  bookLanguage?: 'de' | 'en';  // Book language for localized AI responses
}

// Endpoint mapping lives in ENTITY_INITIATE_ENDPOINTS below. The pre-R42
// mapping that stood here pointed at the `/create` routes fea9a7b52 deleted;
// it survived as dead code because nothing dereferenced it any more except
// generateWorldLore, which therefore answered 404.

// Response key mapping (backend returns different keys)
const RESPONSE_KEYS: Record<EntityType, string> = {
  genre: 'genres',
  worldLore: 'worldLore',  // Singular - returns single object, not array
  setting: 'settings',
  audience: 'audiences',
  plot: 'plots',
  narrative: 'narratives',
  style: 'styles',
  character: 'characters',
  section: 'sections',
};

// R42 / lj05 — Endpoint mapping for the LLMJobOrchestrator-backed
// /initiate variants. Used by generateEntityViaJobPipeline.
const ENTITY_INITIATE_ENDPOINTS: Record<EntityType, string> = {
  genre: '/api/ai/genre/create/initiate',
  worldLore: '/api/ai/world-lore/create/initiate',
  setting: '/api/ai/setting/create/initiate',
  audience: '/api/ai/audience/create/initiate',
  plot: '/api/ai/plot/create/initiate',
  narrative: '/api/ai/narrative/create/initiate',
  style: '/api/ai/style/create/initiate',
  character: '/api/ai/character/create/initiate',
  section: '/api/ai/section/create/initiate',
};

// QuotaInfo interface for credit tracking
export interface QuotaInfo {
  creditsUsed?: number;
  creditsRemaining?: number;
  costDollars?: number;
}

// Result with items and quota info
export interface GenerationResult<T> {
  items: T[];
  quotaInfo?: QuotaInfo;
}

/**
 * BookCreator API Service
 * Handles all entity generation API calls
 */
class BookCreatorService {
  /**
   * Generate entities based on user prompt and book context
   * Returns items and quotaInfo for credit tracking
   */
  async generateEntity<T>(
    entityType: EntityType,
    prompt: string,
    bookContext: BookContext,
    model?: string,
    temperaturePreset?: TemperaturePreset,
    reasoningEffort?: ReasoningEffort
  ): Promise<GenerationResult<T>> {
    return this.generateEntityViaJobPipeline<T>(
      entityType,
      prompt,
      bookContext,
      model,
      temperaturePreset,
      reasoningEffort
    );
  }

  /**
   * R42 / lj05 — Routes entity-generation through the LLMJobOrchestrator
   * `/initiate`+poll pipeline via the shared `postViaJobPipeline` helper.
   */
  private async generateEntityViaJobPipeline<T>(
    entityType: EntityType,
    prompt: string,
    bookContext: BookContext,
    model?: string,
    temperaturePreset?: TemperaturePreset,
    reasoningEffort?: ReasoningEffort
  ): Promise<GenerationResult<T>> {
    const responseKey = RESPONSE_KEYS[entityType];
    const initiateEndpoint = ENTITY_INITIATE_ENDPOINTS[entityType];

    const initBody: EntityGenerationRequest = {
      scribomateBookData: {
        bookId: bookContext.bookId,
        worldId: bookContext.worldId,
        book: bookContext,
      },
      userInstruction: prompt,
      context: {
        entityType,
        timestamp: new Date().toISOString(),
        requestId: `${entityType}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      },
      model,
      temperaturePreset,
      reasoningEffort,
      bookLanguage: bookContext.language || 'de',
    };

    const { data, quotaInfo } = await postViaJobPipeline<Record<string, unknown>>(
      initiateEndpoint,
      initBody,
      { context: `bookCreator.${entityType}` }
    );

    const items = (data?.[responseKey] as T[]) ?? [];
    return {
      items: Array.isArray(items) ? items : [],
      quotaInfo,
    };
  }

  // Convenience methods for each entity type — all dispatch through
  // generateEntity, which has the R42 feature-flag switch.
  async generateGenres(prompt: string, bookContext: BookContext, model?: string, temperaturePreset?: TemperaturePreset, reasoningEffort?: ReasoningEffort): Promise<GenerationResult<Genre>> {
    return this.generateEntity<Genre>('genre', prompt, bookContext, model, temperaturePreset, reasoningEffort);
  }

  /**
   * Generate WorldLore (special handling - returns single object, wrapped in array for consistency)
   */
  async generateWorldLore(prompt: string, bookContext: BookContext, model?: string, temperaturePreset?: TemperaturePreset, reasoningEffort?: ReasoningEffort): Promise<GenerationResult<WorldLore>> {
    // Routed through the /initiate+poll pipeline like every other entity. The
    // legacy `/api/ai/world-lore/create` this used to post to was deleted in
    // fea9a7b52 (R42 Phase 2.2) and had been answering 404 ever since.
    const initiateEndpoint = ENTITY_INITIATE_ENDPOINTS.worldLore;

    const request: EntityGenerationRequest = {
      // bookId stays nested only: `bookCreatorRequestSchema` has no top-level
      // bookId, so z.object would strip one silently. `extractBookId` reads
      // `scribomateBookData.bookId` as an explicit fallback.
      scribomateBookData: {
        bookId: bookContext.bookId,
        worldId: bookContext.worldId,
        book: bookContext,
      },
      userInstruction: prompt,
      context: {
        entityType: 'worldLore',
        timestamp: new Date().toISOString(),
        requestId: `worldLore-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      },
      model,
      temperaturePreset,
      reasoningEffort,
      bookLanguage: bookContext.language || 'de',
    };

    const { data, quotaInfo } = await postViaJobPipeline<Record<string, unknown>>(
      initiateEndpoint,
      request,
      { context: 'bookCreator.worldLore' }
    );

    // WorldLore returns a single object, not an array - wrap it for consistency
    const worldLore = data?.worldLore as WorldLore | undefined;

    return {
      items: worldLore ? [worldLore] : [],
      quotaInfo,
    };
  }

  async generateSettings(prompt: string, bookContext: BookContext, model?: string, temperaturePreset?: TemperaturePreset, reasoningEffort?: ReasoningEffort): Promise<GenerationResult<Setting>> {
    return this.generateEntity<Setting>('setting', prompt, bookContext, model, temperaturePreset, reasoningEffort);
  }

  async generateAudiences(prompt: string, bookContext: BookContext, model?: string, temperaturePreset?: TemperaturePreset, reasoningEffort?: ReasoningEffort): Promise<GenerationResult<Audience>> {
    return this.generateEntity<Audience>('audience', prompt, bookContext, model, temperaturePreset, reasoningEffort);
  }

  async generatePlots(prompt: string, bookContext: BookContext, model?: string, temperaturePreset?: TemperaturePreset, reasoningEffort?: ReasoningEffort): Promise<GenerationResult<Plot>> {
    return this.generateEntity<Plot>('plot', prompt, bookContext, model, temperaturePreset, reasoningEffort);
  }

  async generateNarratives(prompt: string, bookContext: BookContext, model?: string, temperaturePreset?: TemperaturePreset, reasoningEffort?: ReasoningEffort): Promise<GenerationResult<Narrative>> {
    return this.generateEntity<Narrative>('narrative', prompt, bookContext, model, temperaturePreset, reasoningEffort);
  }

  async generateStyles(prompt: string, bookContext: BookContext, model?: string, temperaturePreset?: TemperaturePreset, reasoningEffort?: ReasoningEffort): Promise<GenerationResult<Style>> {
    return this.generateEntity<Style>('style', prompt, bookContext, model, temperaturePreset, reasoningEffort);
  }

  async generateCharacters(prompt: string, bookContext: BookContext, model?: string, temperaturePreset?: TemperaturePreset, reasoningEffort?: ReasoningEffort): Promise<GenerationResult<Character>> {
    return this.generateEntity<Character>('character', prompt, bookContext, model, temperaturePreset, reasoningEffort);
  }

  async generateSections(prompt: string, bookContext: BookContext, model?: string, temperaturePreset?: TemperaturePreset, reasoningEffort?: ReasoningEffort): Promise<GenerationResult<Section>> {
    return this.generateEntity<Section>('section', prompt, bookContext, model, temperaturePreset, reasoningEffort);
  }
}

// Export singleton instance
export const bookCreatorService = new BookCreatorService();
