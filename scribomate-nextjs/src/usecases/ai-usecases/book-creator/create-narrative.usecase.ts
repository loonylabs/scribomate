// src/usecases/ai-usecases/book-creator/create-narrative.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from './book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

// Schema transformation
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { narrativeSchema } from '@/lib/ai/schemas';

/**
 * Interface for the narrative creation request
 */
export interface CreateNarrativeRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for the narrative impact details
 * Uses English internal keys
 */
export interface NarrativeImpact {
  readerExperience: string;
  narrativeStrengths: string[];
  challenges: string[];
}

/**
 * Interface for the narrative style elements
 * Uses English internal keys
 */
export interface NarrativeStyleElements {
  dialoguePortion: string;
  dialogueStyle: string;
  linguisticStyle: string;
  sentenceComplexity: string;
  rhythm: string;
}

/**
 * Interface for the narrative details
 * Uses English internal keys
 */
export interface NarrativeDetails {
  name: string;
  description: string;
  narrativeTechnique: string;
  temporalStructure: string;
  perspective: string;
  impact?: NarrativeImpact;
  styleElements?: NarrativeStyleElements;
}

/**
 * Interface for the narrative creation result
 */
export interface CreateNarrativeResult extends BaseAIResult {
  generatedContent: string;
  narratives: NarrativeDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Default fallback narratives when LLM fails or returns insufficient data.
 * Used to ensure exactly 2 narratives are always returned.
 */
const DEFAULT_NARRATIVE_OPTIONS: NarrativeDetails[] = [
  {
    name: 'In Medias Res',
    description: 'The story begins in the middle of the action, providing background information through flashbacks.',
    narrativeTechnique: 'Direct entry with flashbacks',
    temporalStructure: 'Non-chronological with flashbacks',
    perspective: 'Limited third-person perspective',
    impact: {
      readerExperience: 'Immediacy and suspense',
      narrativeStrengths: ['Captivating opening', 'Tension building', 'Arousing curiosity'],
      challenges: ['Balancing present and flashbacks', 'Maintaining clarity']
    },
    styleElements: {
      dialoguePortion: 'Medium',
      dialogueStyle: 'Lively and dynamic',
      linguisticStyle: 'Direct and gripping',
      sentenceComplexity: 'Medium',
      rhythm: 'Variable with fast action scenes'
    }
  },
  {
    name: 'Episodic Structure',
    description: 'A series of loosely connected adventures or episodes linked by main characters or themes.',
    narrativeTechnique: 'Sequence of individual episodes',
    temporalStructure: 'Chronological with possible time jumps between episodes',
    perspective: 'Consistent narrative perspective across episodes',
    impact: {
      readerExperience: 'Variety and discovery',
      narrativeStrengths: ['Flexibility', 'Diverse adventures', 'Easy to expand'],
      challenges: ['Maintaining coherence', 'Tension arc across episodes']
    },
    styleElements: {
      dialoguePortion: 'High',
      dialogueStyle: 'Authentic and character-specific',
      linguisticStyle: 'Varied',
      sentenceComplexity: 'Simple to medium',
      rhythm: 'Mixed with clear transitions'
    }
  }
];

/**
 * Plot structure names that should trigger contamination handling.
 */
const PLOT_STRUCTURE_NAMES = [
  'Three-Act Structure', 'Freytag\'s Pyramid', 'Hero\'s Journey',
  'Fichtean Curve', 'Dan Harmon\'s Story Circle', 'Anti-Plot'
];

/**
 * Use case for creating narrative structures using AI.
 *
 * Extends BookCreatorBaseUseCase for:
 * - Locale management
 * - Book context enrichment
 * - PromptBuilderService integration
 */
export class CreateNarrativeUseCase extends BookCreatorBaseUseCase<
  CreateNarrativeRequest,
  CreateNarrativeResult
> {
  readonly useCase: UseCase = 'generate-narrative';

  /** EntityTransformer for narrative schema */
  private readonly transformer = new EntityTransformer<NarrativeDetails[]>(narrativeSchema);

  protected getEntityName(): string {
    return 'narrative';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für narrative Strukturen. Erstelle detaillierte Erzählstrukturen im JSON-Format.'
      : 'You are an expert in narrative structures. Create detailed narrative structures in JSON format.';
  }

  /**
   * Transform LLM response using EntityTransformer.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateNarrativeResult {
    let narratives: NarrativeDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);

      if (!Array.isArray(rawData)) {
        throw new Error('Response is not an array of narratives');
      }

      if (rawData.length !== 2) {
        logger.warn(`Expected 2 narratives, but got ${rawData.length}`, {
          context: this.constructor.name,
          metadata: { locale: this._currentLocale }
        });
      }

      // Transform using EntityTransformer (locale-aware)
      narratives = this.transformer.fromLLM(rawData, this._currentLocale);

      // Post-process: Check for plot contamination and validate
      narratives = narratives.map((narrative, index) => {
        let finalName = narrative.name;
        let finalDescription = narrative.description;

        // Check for plot structure contamination
        if (PLOT_STRUCTURE_NAMES.includes(narrative.name)) {
          logger.warn('Narrative has a plot structure name instead of narrative structure', {
            context: this.constructor.name,
            metadata: { name: narrative.name }
          });
          finalName = 'Adapted Narrative Structure';
          finalDescription = 'A narrative structure adapted to the story.';
        }

        // Validate required fields
        if (!finalName || !finalDescription || !narrative.narrativeTechnique) {
          logger.warn('Narrative is missing required fields', {
            context: this.constructor.name,
            metadata: { index, narrative }
          });
        }

        return {
          ...narrative,
          name: finalName,
          description: finalDescription,
        };
      });

      // Ensure exactly 2 narratives
      if (narratives.length < 2) {
        for (let i = narratives.length; i < 2; i++) {
          narratives.push(DEFAULT_NARRATIVE_OPTIONS[i]);
        }
      }

    } catch (error) {
      logger.error('Failed to create valid narrative details', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          locale: this._currentLocale,
          content
        }
      });

      // Use fallback narratives
      narratives = [...DEFAULT_NARRATIVE_OPTIONS];
    }

    return {
      generatedContent: content,
      narratives,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createNarrativeUseCase = new CreateNarrativeUseCase();
