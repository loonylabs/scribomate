/**
 * ValidateLoreConsistencyUseCase
 *
 * Validates draft content against WorldLore to detect consistency issues.
 * Used in Section Creator after draft generation to warn about conflicts.
 *
 * @since WorldLore Feature - Enhanced World Building
 */

import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import {
  LORE_VALIDATION,
  type WorldLore,
  type LoreValidationResult,
  type LoreConflict,
  type LoreConflictType,
  type LoreConflictSeverity,
} from '@/types/world-lore.types';

/**
 * Context for the section being validated
 */
export interface SectionContext {
  /** Title of the section */
  title: string;
  /** Episode number */
  episodeNumber: number;
}

/**
 * Request interface for lore validation
 */
export interface ValidateLoreConsistencyRequest extends BaseEntityCreatorRequest {
  /** The WorldLore to validate against */
  prompt: ValidateLoreInput;
  /** Book language for localized prompts */
  bookLanguage?: Locale;
}

/**
 * Input structure for lore validation
 */
export interface ValidateLoreInput {
  /** The WorldLore to validate against */
  worldLore: WorldLore;
  /** The draft content to validate */
  draftContent: string;
  /** Context about the section */
  sectionContext: SectionContext;
}

/**
 * Result interface for lore validation
 */
export interface ValidateLoreConsistencyResult extends BaseAIResult {
  generatedContent: string;
  validationResult: LoreValidationResult;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Raw conflict from LLM response
 */
interface RawLoreConflict {
  type?: string;
  conflict_type?: string;
  Konflikt_Typ?: string;
  severity?: string;
  Schweregrad?: string;
  description?: string;
  Beschreibung?: string;
  related_lore_id?: string;
  relatedLoreId?: string;
  Zugehoerige_Lore_ID?: string;
  suggestion?: string;
  Vorschlag?: string;
}

/**
 * Raw validation result from LLM
 */
interface RawValidationResult {
  is_consistent?: boolean;
  isConsistent?: boolean;
  Konsistent?: boolean;
  consistency_score?: number;
  consistencyScore?: number;
  Konsistenz_Wert?: number;
  conflicts?: RawLoreConflict[];
  Konflikte?: RawLoreConflict[];
}

/**
 * Valid conflict types
 */
const VALID_CONFLICT_TYPES: LoreConflictType[] = [
  'rule_violation',
  'fact_contradiction',
  'naming_inconsistency',
];

/**
 * Valid severity levels
 */
const VALID_SEVERITIES: LoreConflictSeverity[] = ['warning', 'error'];

/**
 * UseCase for validating content against WorldLore.
 */
export class ValidateLoreConsistencyUseCase extends EntityCreatorBaseUseCase<
  ValidateLoreConsistencyRequest,
  ValidateLoreConsistencyResult
> {
  readonly useCase: UseCase = 'validate-lore-consistency';


  protected getEntityName(): string {
    return 'loreValidation';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Weltenbau-Konsistenz. Prüfe den Text auf Widersprüche zu den Weltregeln.'
      : 'You are an expert in world-building consistency. Check the text for contradictions to world rules.';
  }

  /**
   * Format the validation input as a user message.
   */
  protected formatUserMessage(input: ValidateLoreInput): string {
    const { worldLore, draftContent, sectionContext } = input;
    const isGerman = this._currentLocale === 'de';

    const parts: string[] = [];

    // Add WorldLore context
    parts.push(isGerman ? '## Weltregeln (WorldLore)' : '## World Rules (WorldLore)');
    parts.push('');
    parts.push(isGerman ? `**Prämisse:** ${worldLore.premise}` : `**Premise:** ${worldLore.premise}`);
    parts.push('');

    // Add rules
    if (worldLore.rules.length > 0) {
      parts.push(isGerman ? '**Regeln:**' : '**Rules:**');
      worldLore.rules.forEach((rule, i) => {
        const immutableTag = rule.immutable ? (isGerman ? ' [unveränderlich]' : ' [immutable]') : '';
        parts.push(`${i + 1}. [${rule.id}] ${rule.rule}${immutableTag}`);
      });
      parts.push('');
    }

    // Add established facts
    if (worldLore.facts.length > 0) {
      parts.push(isGerman ? '**Etablierte Fakten:**' : '**Established Facts:**');
      worldLore.facts.forEach((fact, i) => {
        parts.push(`${i + 1}. [${fact.id}] ${fact.fact}`);
      });
      parts.push('');
    }

    // Add naming conventions
    if (worldLore.namingConventions) {
      parts.push(isGerman ? '**Namenskonventionen:**' : '**Naming Conventions:**');
      if (worldLore.namingConventions.characters) {
        parts.push(isGerman
          ? `- Charaktere: ${worldLore.namingConventions.characters}`
          : `- Characters: ${worldLore.namingConventions.characters}`
        );
      }
      if (worldLore.namingConventions.places) {
        parts.push(isGerman
          ? `- Orte: ${worldLore.namingConventions.places}`
          : `- Places: ${worldLore.namingConventions.places}`
        );
      }
      parts.push('');
    }

    // Add section context
    parts.push(isGerman ? '## Zu prüfender Text' : '## Text to Validate');
    parts.push(isGerman
      ? `Episode ${sectionContext.episodeNumber}, Abschnitt: "${sectionContext.title}"`
      : `Episode ${sectionContext.episodeNumber}, Section: "${sectionContext.title}"`
    );
    parts.push('');
    parts.push('```');
    parts.push(draftContent);
    parts.push('```');
    parts.push('');

    // Add instructions
    parts.push(isGerman
      ? '## Aufgabe\nPrüfe den Text auf Konsistenz mit den Weltregeln. Identifiziere Widersprüche, Regelverletzungen und Namensinkonsistenzen.'
      : '## Task\nValidate the text for consistency with world rules. Identify contradictions, rule violations, and naming inconsistencies.'
    );

    return parts.join('\n');
  }

  /**
   * Transform LLM response to LoreValidationResult.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): ValidateLoreConsistencyResult {
    let validationResult: LoreValidationResult;

    try {
      const rawData = JSON.parse(content) as RawValidationResult;
      validationResult = this.transformRawValidation(rawData);
    } catch (error) {
      logger.error('Failed to parse lore validation response', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          locale: this._currentLocale,
          content,
        },
      });

      // Fallback: assume consistent if parsing fails
      validationResult = {
        isConsistent: true,
        consistencyScore: LORE_VALIDATION.SCORE_DEFAULT,
        conflicts: [],
      };
    }

    return {
      generatedContent: content,
      validationResult,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }

  /**
   * Transform raw LLM response to typed LoreValidationResult.
   */
  private transformRawValidation(raw: RawValidationResult): LoreValidationResult {
    const isConsistent =
      raw.is_consistent ?? raw.isConsistent ?? raw.Konsistent ?? true;
    const consistencyScore =
      raw.consistency_score ?? raw.consistencyScore ?? raw.Konsistenz_Wert ?? LORE_VALIDATION.SCORE_DEFAULT;

    const rawConflicts = raw.conflicts ?? raw.Konflikte ?? [];
    const conflicts: LoreConflict[] = rawConflicts.map((c) => this.transformConflict(c));

    return {
      isConsistent,
      consistencyScore: Math.max(LORE_VALIDATION.SCORE_MIN, Math.min(LORE_VALIDATION.SCORE_MAX, consistencyScore)),
      conflicts,
    };
  }

  /**
   * Transform a raw conflict to typed LoreConflict.
   */
  private transformConflict(raw: RawLoreConflict): LoreConflict {
    const type = this.normalizeConflictType(
      raw.type ?? raw.conflict_type ?? raw.Konflikt_Typ ?? 'rule_violation'
    );
    const severity = this.normalizeSeverity(
      raw.severity ?? raw.Schweregrad ?? 'warning'
    );

    return {
      type,
      severity,
      description: raw.description ?? raw.Beschreibung ?? '',
      relatedLoreId: raw.related_lore_id ?? raw.relatedLoreId ?? raw.Zugehoerige_Lore_ID,
      suggestion: raw.suggestion ?? raw.Vorschlag,
    };
  }

  /**
   * Normalize conflict type to valid enum value.
   */
  private normalizeConflictType(type: string): LoreConflictType {
    const normalized = type.toLowerCase().replace(/-/g, '_');

    // Map German types
    const typeMap: Record<string, LoreConflictType> = {
      regelverletzung: 'rule_violation',
      fakten_widerspruch: 'fact_contradiction',
      namens_inkonsistenz: 'naming_inconsistency',
    };

    if (VALID_CONFLICT_TYPES.includes(normalized as LoreConflictType)) {
      return normalized as LoreConflictType;
    }

    return typeMap[normalized] || 'rule_violation';
  }

  /**
   * Normalize severity to valid enum value.
   */
  private normalizeSeverity(severity: string): LoreConflictSeverity {
    const normalized = severity.toLowerCase();

    const severityMap: Record<string, LoreConflictSeverity> = {
      warnung: 'warning',
      fehler: 'error',
    };

    if (VALID_SEVERITIES.includes(normalized as LoreConflictSeverity)) {
      return normalized as LoreConflictSeverity;
    }

    return severityMap[normalized] || 'warning';
  }
}

// Singleton instance
export const validateLoreConsistencyUseCase = new ValidateLoreConsistencyUseCase();
