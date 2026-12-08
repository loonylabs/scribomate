/**
 * GenerateWorldLoreUseCase
 *
 * Creates world-level consistency data (WorldLore) for a story world.
 * This includes the world premise, rules, places, and naming conventions.
 *
 * Used in Book Creator wizard to establish world consistency across episodes.
 *
 * @since WorldLore Feature - Enhanced World Building
 */

import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from '../book-creator/book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type {
  WorldLore,
  LoreRule,
  LorePlace,
  LoreNamingConventions,
  LoreRuleCategory,
} from '@/types/world-lore.types';
import { createLoreRule, createLorePlace } from '@/types/world-lore.types';

/**
 * Request interface for WorldLore generation
 */
export interface GenerateWorldLoreRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Result interface for WorldLore generation
 */
export interface GenerateWorldLoreResult extends BaseAIResult {
  generatedContent: string;
  worldLore: WorldLore;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Raw rule from LLM response (before ID generation)
 */
interface RawLoreRule {
  rule: string;
  category: string;
  immutable: boolean;
}

/**
 * Raw place from LLM response (before ID generation)
 * Supports both English and German field names from LLM output
 */
interface RawLorePlace {
  name?: string;
  Name?: string;
  description?: string;
  Beschreibung?: string;
}

/**
 * Raw WorldLore from LLM response (before transformation)
 */
interface RawWorldLore {
  premise?: string;
  world_premise?: string;
  Welt_Praemisse?: string;
  rules?: RawLoreRule[];
  world_rules?: RawLoreRule[];
  Welt_Regeln?: RawLoreRule[];
  places?: RawLorePlace[];
  world_places?: RawLorePlace[];
  Welt_Orte?: RawLorePlace[];
  naming_conventions?: Partial<LoreNamingConventions>;
  namingConventions?: Partial<LoreNamingConventions>;
  Namenskonventionen?: Partial<LoreNamingConventions>;
}

/**
 * Valid rule categories
 */
const VALID_RULE_CATEGORIES: LoreRuleCategory[] = ['magic', 'physics', 'society', 'technology', 'other'];

/**
 * UseCase for generating WorldLore.
 */
export class GenerateWorldLoreUseCase extends BookCreatorBaseUseCase<
  GenerateWorldLoreRequest,
  GenerateWorldLoreResult
> {
  readonly useCase: UseCase = 'generate-world-lore';

  protected getEntityName(): string {
    return 'worldLore';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Weltenbau. Erstelle detaillierte Weltregeln und -orte im JSON-Format.'
      : 'You are an expert in world-building. Create detailed world rules and places in JSON format.';
  }

  /**
   * Transform LLM response to WorldLore.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateWorldLoreResult {
    let worldLore: WorldLore;

    try {
      const rawData = JSON.parse(content) as RawWorldLore;
      worldLore = this.transformRawWorldLore(rawData);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to parse WorldLore response — will retry if configured', {
        context: this.constructor.name,
        metadata: {
          error: errorMsg,
          locale: this._currentLocale,
          contentPreview: content.substring(0, 300),
        },
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `WorldLore generation failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this
      return {
        generatedContent: content,
        worldLore: {
          premise: '',
          rules: [],
          places: [],
          namingConventions: undefined,
          facts: [],
        },
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
      };
    }

    return {
      generatedContent: content,
      worldLore,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }

  /**
   * Transform raw LLM response to typed WorldLore.
   */
  private transformRawWorldLore(raw: RawWorldLore): WorldLore {
    // Extract premise (handle multiple key formats)
    const premise = raw.premise || raw.world_premise || raw.Welt_Praemisse || '';

    // Extract rules (handle multiple key formats)
    const rawRules = raw.rules || raw.world_rules || raw.Welt_Regeln || [];
    const rules: LoreRule[] = rawRules.map((r) => this.transformRule(r));

    // Extract places (handle multiple key formats)
    const rawPlaces = raw.places || raw.world_places || raw.Welt_Orte || [];
    const places: LorePlace[] = rawPlaces.map((p) => this.transformPlace(p));

    // Extract naming conventions (handle multiple key formats)
    const rawNaming = raw.naming_conventions || raw.namingConventions || raw.Namenskonventionen;
    const namingConventions: LoreNamingConventions | undefined = rawNaming
      ? {
          characters: rawNaming.characters || (rawNaming as Record<string, string>)['Charaktere'] || undefined,
          places: rawNaming.places || (rawNaming as Record<string, string>)['Orte'] || undefined,
        }
      : undefined;

    return {
      premise,
      rules,
      places,
      namingConventions,
      facts: [], // Facts are extracted during writing, not generation
    };
  }

  /**
   * Transform a raw rule to typed LoreRule with generated ID.
   */
  private transformRule(raw: RawLoreRule): LoreRule {
    const category = this.normalizeRuleCategory(raw.category);
    return createLoreRule(raw.rule || '', category, raw.immutable ?? false);
  }

  /**
   * Normalize rule category to valid enum value.
   */
  private normalizeRuleCategory(category: string): LoreRuleCategory {
    const normalized = category?.toLowerCase() || 'other';

    // Map German categories
    const categoryMap: Record<string, LoreRuleCategory> = {
      magie: 'magic',
      physik: 'physics',
      gesellschaft: 'society',
      technologie: 'technology',
      sonstiges: 'other',
      andere: 'other',
    };

    if (VALID_RULE_CATEGORIES.includes(normalized as LoreRuleCategory)) {
      return normalized as LoreRuleCategory;
    }

    return categoryMap[normalized] || 'other';
  }

  /**
   * Transform a raw place to typed LorePlace with generated ID.
   */
  private transformPlace(raw: RawLorePlace): LorePlace {
    return createLorePlace(
      raw.name || raw.Name || '',
      raw.description || raw.Beschreibung || ''
    );
  }

}

// Singleton instance
export const generateWorldLoreUseCase = new GenerateWorldLoreUseCase();
