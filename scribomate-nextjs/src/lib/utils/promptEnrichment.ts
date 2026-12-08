// src/lib/utils/promptEnrichment.ts
/**
 * Prompt enrichment utility for BookCreator
 * Handles compression view preferences to inject compressed or raw data into AI context
 */

import type { BookContext } from '@/lib/services/bookCreator.service';
import { logger } from '@/lib/logging';

/**
 * Compression view preferences structure
 * Single entities use boolean, multi-item entities use Record<itemId, boolean>
 * Note: Storage type allows boolean | Record for backward compatibility
 */
export interface CompressionViewPreferences {
  genre?: boolean;
  setting?: boolean;
  audience?: boolean;
  plot?: boolean;
  narrative?: boolean;
  style?: boolean;
  character?: boolean | Record<string, boolean>;
  section?: boolean | Record<string, boolean>;
}

/**
 * Enriched book context ready for AI calls
 * Entities may be replaced with their compressed string when preferences are set
 */
export interface EnrichedBookContext {
  bookId?: string;
  bookType?: string;
  genre?: any;
  setting?: any;
  audience?: any;
  plot?: any;
  narrative?: any;
  style?: any;
  characters?: any[];
  sections?: any[];
}

/**
 * Entity type mapping for context keys
 */
const ENTITY_KEY_MAP: Record<string, string> = {
  bookType: 'bookType',
  genre: 'genre',
  setting: 'setting',
  audience: 'audience',
  plot: 'plot',
  narrative: 'narrative',
  style: 'style',
  character: 'characters',
  characters: 'characters',
  section: 'sections',
  sections: 'sections',
};

/**
 * Check if an item has compression data
 */
function hasCompressionData(item: any): boolean {
  return item && typeof item === 'object' && item._compression?.compressed;
}

/**
 * Get the compressed string from an item
 */
function getCompressedData(item: any): string {
  return item._compression.compressed;
}

/**
 * Process a single entity: return compressed string if preferences allow, otherwise return raw
 */
function processEntity(
  entity: any,
  entityType: string,
  compressionPrefs: CompressionViewPreferences
): any {
  if (!entity) return entity;

  const useCompression = compressionPrefs[entityType as keyof CompressionViewPreferences];

  // Single entity with compression data and user wants compressed
  if (hasCompressionData(entity) && useCompression === true) {
    logger.debug('Using compressed data for entity', {
      context: 'promptEnrichment',
      entityType,
      originalSize: JSON.stringify(entity).length,
      compressedSize: entity._compression.compressed.length,
      reduction: entity._compression.metrics?.reductionPercentage,
    });
    return getCompressedData(entity);
  }

  return entity;
}

/**
 * Process an array of entities (like characters or sections)
 * Each item is checked individually against per-item preferences
 */
function processEntityArray(
  entities: any[],
  entityType: 'character' | 'section',
  compressionPrefs: CompressionViewPreferences
): any[] {
  if (!entities || !Array.isArray(entities)) return entities;

  const prefKey = entityType as keyof CompressionViewPreferences;
  const itemPrefs = compressionPrefs[prefKey];

  return entities.map(item => {
    if (!item) return item;

    const itemId = item._id || item.id;

    // Check per-item preference for multi-item entities
    let useCompression = false;

    // If itemPrefs is a boolean (legacy/simple mode), apply to all items
    if (typeof itemPrefs === 'boolean') {
      useCompression = itemPrefs;
    }
    // If itemPrefs is an object, look up per-item preference
    else if (typeof itemPrefs === 'object' && itemPrefs !== null && itemId) {
      useCompression = (itemPrefs as Record<string, boolean>)[itemId] ?? false;
    }

    if (hasCompressionData(item) && useCompression) {
      logger.debug('Using compressed data for entity item', {
        context: 'promptEnrichment',
        entityType,
        itemId,
        originalSize: JSON.stringify(item).length,
        compressedSize: item._compression.compressed.length,
        reduction: item._compression.metrics?.reductionPercentage,
      });
      return getCompressedData(item);
    }

    return item;
  });
}

/**
 * Enrich book context with compression preferences
 * Replaces entities with their compressed versions when preferences indicate
 *
 * @param bookContext - The raw book context with all entity data
 * @param compressionPrefs - User preferences for which entities to show compressed
 * @param currentStep - Optional: exclude this entity type from context (for generation requests)
 * @returns Enriched context ready for AI calls
 */
export function enrichBookContext(
  bookContext: BookContext,
  compressionPrefs: CompressionViewPreferences,
  currentStep?: string
): EnrichedBookContext {
  // Start with a copy
  let ctx: EnrichedBookContext = {
    bookId: bookContext.bookId,
    bookType: bookContext.bookType,
    genre: bookContext.genre,
    setting: bookContext.setting,
    audience: bookContext.audience,
    plot: bookContext.plot,
    narrative: bookContext.narrative,
    style: bookContext.style,
    characters: bookContext.characters,
    sections: bookContext.sections,
  };

  // Optionally remove current step from context (to avoid self-reference)
  if (currentStep) {
    const keyToRemove = ENTITY_KEY_MAP[currentStep];
    if (keyToRemove && keyToRemove in ctx) {
      delete (ctx as any)[keyToRemove];
    }
  }

  // Process single entities
  const singleEntities = ['genre', 'setting', 'audience', 'plot', 'narrative', 'style'] as const;
  for (const entityType of singleEntities) {
    if (ctx[entityType]) {
      ctx[entityType] = processEntity(ctx[entityType], entityType, compressionPrefs);
    }
  }

  // Process multi-item entities
  if (ctx.characters && ctx.characters.length > 0) {
    ctx.characters = processEntityArray(ctx.characters, 'character', compressionPrefs);
  }

  if (ctx.sections && ctx.sections.length > 0) {
    ctx.sections = processEntityArray(ctx.sections, 'section', compressionPrefs);
  }

  // Filter out empty/null values
  ctx = Object.fromEntries(
    Object.entries(ctx).filter(([, v]) => {
      if (v == null) return false;
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === 'object') return Object.keys(v).length > 0;
      if (typeof v === 'string') return v.trim().length > 0;
      return true;
    })
  ) as EnrichedBookContext;

  return ctx;
}

/**
 * Calculate potential token savings from compression
 */
export function calculateCompressionSavings(
  bookContext: BookContext,
  compressionPrefs: CompressionViewPreferences
): { originalSize: number; enrichedSize: number; savedBytes: number; savedPercentage: number } {
  const originalSize = JSON.stringify(bookContext).length;
  const enrichedContext = enrichBookContext(bookContext, compressionPrefs);
  const enrichedSize = JSON.stringify(enrichedContext).length;
  const savedBytes = originalSize - enrichedSize;
  const savedPercentage = originalSize > 0 ? Math.round((savedBytes / originalSize) * 100) : 0;

  return {
    originalSize,
    enrichedSize,
    savedBytes,
    savedPercentage
  };
}
