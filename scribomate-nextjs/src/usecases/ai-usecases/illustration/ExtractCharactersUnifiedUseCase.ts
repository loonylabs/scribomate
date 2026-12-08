/**
 * ExtractCharactersUnifiedUseCase
 *
 * Unified character extraction for all workflows (Story Spark, Whiteboard, Book Creator).
 * Replaces both ExtractProtagonistDescription and ExtractCharactersForIllustration.
 *
 * Mode-based extraction:
 * - 'protagonist-plus': Protagonist + optional sidekick (max 2) - for Story Spark
 * - 'all-characters': All important characters (max 5) - for Whiteboard/Book Creator
 *
 * Pattern: Based on AdaptiveIdeation bookType guidance pattern.
 *
 * @module usecases/ai-usecases/illustration/ExtractCharactersUnifiedUseCase
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { getJsonFormattingText } from '@/lib/ai/prompts';
import { v4 as uuidv4 } from 'uuid';
import {
  buildSystemMessage,
  generateJsonSchema,
} from '@/lib/ai/prompts/illustration/extract-characters-unified.prompts';
import type {
  ExtractCharactersUnifiedInput,
} from '@/shared/types/tti.usecase.types';
import type {
  CharacterVisualDetails,
  CharacterExtractionMode,
} from '@/shared/types/tti.character.types';
import type { Locale } from '@/lib/ai/schemas/types';
import { type UseCase } from '@/shared/config/usecase.config';

/**
 * Raw character shape produced by the LLM extraction step — intentionally wider
 * than `IllustrationCharacter` (which is a slim rendering overlay post-R40). The
 * route-level `afterUseCaseSuccess` hook consumes this shape to upsert entities
 * into `cnt_entities` and then builds slim overlays for the illustration state.
 */
export interface ExtractedCharacter {
  id: string;
  name: string;
  gender: 'male' | 'female' | 'nonbinary' | 'unknown';
  species?: string;
  visualDescription: string;
  details: CharacterVisualDetails;
  source: 'mira-cards' | 'whiteboard' | 'book-creator';
}

// ============================================
// REQUEST / RESULT TYPES
// ============================================

/**
 * Request interface for the UseCase.
 */
export interface ExtractCharactersUnifiedRequest extends IllustrationBaseRequest {
  prompt: ExtractCharactersUnifiedInput;
  model?: string;
  bookLanguage?: Locale;
  /**
   * Extraction mode (required):
   * - 'protagonist-plus': Protagonist + optional sidekick (max 2)
   * - 'all-characters': All important characters (max 5)
   */
  mode: CharacterExtractionMode;
  /** Source workflow for character attribution (required) */
  source: 'mira-cards' | 'whiteboard' | 'book-creator';
}

/**
 * Result interface from the UseCase.
 *
 * After R40 the UseCase no longer returns slim `IllustrationCharacter` overlays
 * directly — it emits the full LLM-extracted shape and the route handler is in
 * charge of splitting that into (a) entity upserts and (b) slim overlays.
 */
export interface ExtractCharactersUnifiedResult extends BaseAIResult {
  characters: ExtractedCharacter[];
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USECASE CLASS
// ============================================

/**
 * Unified UseCase for extracting character visual descriptions from story content.
 *
 * Supports two modes:
 * - 'protagonist-plus': Focused extraction for protagonist + optional sidekick
 * - 'all-characters': Multi-character extraction for all important characters
 */
export class ExtractCharactersUnifiedUseCase extends IllustrationBaseUseCase<
  ExtractCharactersUnifiedRequest,
  ExtractCharactersUnifiedResult
> {
  readonly useCase: UseCase = 'illustration-extract-characters';

  /** Current extraction mode */
  private _mode: CharacterExtractionMode = 'all-characters';

  /** Track source for character attribution */
  private _source: 'mira-cards' | 'whiteboard' | 'book-creator' = 'whiteboard';

  /**
   * Entity name for prompt registry lookup.
   */
  protected getEntityName(): string {
    return 'characters-unified';
  }

  /**
   * Override execute to store mode/source before delegation.
   */
  public override async execute(
    request: ExtractCharactersUnifiedRequest
  ): Promise<ExtractCharactersUnifiedResult> {
    // Store mode and source for prompt/result creation
    this._mode = request.mode;
    this._source = request.source;

    return super.execute(request);
  }

  /**
   * Build system message with mode-specific guidance (always English).
   */
  protected override getSystemMessage(request?: ExtractCharactersUnifiedRequest): string {
    const mode = request?.mode || this._mode;
    return buildSystemMessage(mode);
  }

  /**
   * Fallback system message if prompt builder fails.
   */
  protected override getFallbackSystemMessage(_locale: Locale): string {
    return 'You are an expert at extracting visual character descriptions from stories for illustration purposes.';
  }

  /**
   * Format the user message with all context for character extraction.
   * Labels are always English (matching the unified system prompt).
   * Story content remains in bookLanguage.
   */
  protected formatUserMessage(input: ExtractCharactersUnifiedInput): string {
    const {
      storyTitle,
      premise,
      sections,
      mainCharacter,
      supportingCharacters,
      existingCharacters,
      conversationContext,
      childName,
      childAge,
    } = input;

    // Build section content (limit to first 3 for token efficiency)
    const relevantSections = sections.slice(0, 3);
    const sectionsText =
      relevantSections.length > 0
        ? relevantSections
            .map((s, i) => `Section ${i + 1}: "${s.title}"\n${s.content}`)
            .join('\n\n')
        : 'No sections available.';

    // Build main character context (for Story Spark / Whiteboard)
    let mainCharacterText = '';
    if (mainCharacter) {
      const traits = mainCharacter.traits?.join(', ') || 'none';
      const speciesLine = mainCharacter.species ? `\n- Species/Type: ${mainCharacter.species}` : '';
      const genderLine = mainCharacter.gender ? `\n- Gender: ${mainCharacter.gender}` : '';
      const appearanceLine = mainCharacter.appearance ? `\n- Appearance: ${mainCharacter.appearance}` : '';
      mainCharacterText = `\n\nMAIN CHARACTER INFO:\n- Name: ${mainCharacter.name}\n- Description: ${mainCharacter.description || 'None'}\n- Traits: ${traits}${speciesLine}${genderLine}${appearanceLine}`;
    }

    // Build child personalization context (for Story Spark)
    let personalizationText = '';
    if (childName) {
      personalizationText += `\n\nPERSONALIZATION:\n- Child's name: ${childName}`;
      if (childAge) {
        personalizationText += `\n- Age: ${childAge} years`;
      }
    }

    // Build supporting characters context (for Whiteboard)
    let supportingCharactersText = '';
    if (supportingCharacters && supportingCharacters.length > 0) {
      const charList = supportingCharacters
        .map((c) => {
          let line = `- ${c.name}: ${c.role}`;
          if (c.species) line += ` [Species: ${c.species}]`;
          if (c.gender) line += ` [Gender: ${c.gender}]`;
          if (c.appearance) line += ` [Appearance: ${c.appearance}]`;
          return line;
        })
        .join('\n');

      supportingCharactersText = `\n\nSUPPORTING CHARACTERS INFO:\n${charList}`;
    }

    // Build existing-characters context. Schema-Split: this block now
    // gets populated for EVERY flow (Book-Creator wizard, plus Story-Spark
    // and Whiteboard via the route's enrichBody hook that loads from
    // cnt_entities). The system prompt instructs the LLM to emit the
    // EXACT existing name when an extracted character matches one in
    // this list — preventing the duplicate-entity bug where the visual
    // extract invented "Mausi" instead of matching "Die leuchtende Maus".
    let existingCharactersText = '';
    if (existingCharacters && existingCharacters.length > 0) {
      const charList = existingCharacters
        .map((c) => {
          const traits = c.traits?.join(', ') || 'none';
          const idParts: string[] = [];
          if (c.gender) idParts.push(`gender: ${c.gender}`);
          if (c.species) idParts.push(`species: ${c.species}`);
          if (c.role) idParts.push(`role: ${c.role}`);
          if (typeof c.isProtagonist === 'boolean') {
            idParts.push(`isProtagonist: ${c.isProtagonist}`);
          }
          const identitySuffix = idParts.length > 0 ? ` | ${idParts.join(' | ')}` : '';
          return `- ${c.name}${identitySuffix} | description: ${c.description || 'No description'} | traits: ${traits}`;
        })
        .join('\n');

      existingCharactersText = `\n\nEXISTING CHARACTERS (use these EXACT names AND identity values — match by species + role + story context, never invent name variants, never override gender/species/role/isProtagonist on these characters):\n${charList}`;
    }

    // Build conversation context (for Whiteboard)
    let conversationText = '';
    if (conversationContext) {
      conversationText = `\n\nCONVERSATION CONTEXT:\n${conversationContext}`;
    }

    // JSON schema for output (always English)
    const jsonInstruction = getJsonFormattingText('en');
    const jsonSchema = generateJsonSchema();

    return `Extract detailed visual descriptions of characters from the following story content.

STORY TITLE: ${storyTitle}

PREMISE:
${premise}${mainCharacterText}${supportingCharactersText}${personalizationText}${existingCharactersText}${conversationText}

SECTIONS:
${sectionsText}

OUTPUT FORMAT:
${jsonInstruction}

${jsonSchema}`;
  }

  /**
   * Parse LLM response and create result.
   * Expects English keys from unified prompt, but keeps DE fallbacks for robustness.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): ExtractCharactersUnifiedResult {
    try {
      const cleanContent = this.cleanJsonResponse(content);
      const rawData = JSON.parse(cleanContent);

      // Primary: English keys. Fallback: German keys (legacy/robustness)
      const rawCharacters = rawData.characters || rawData.charaktere || [];

      // Transform to ExtractedCharacter format (LLM output shape — route handler splits into entity + overlay)
      const validGenders = ['male', 'female', 'nonbinary', 'unknown'] as const;
      const characters: ExtractedCharacter[] = rawCharacters.map(
        (char: Record<string, unknown>) => {
          const rawDetails = (char.details || {}) as Record<string, string>;
          const rawHeightCategory = rawDetails.heightCategory || rawDetails.groessenKategorie || '';
          const validHeightCategories = ['very-short', 'short', 'average', 'tall', 'very-tall'];
          // Schema-Split: `age` and `personality` no longer requested in the
          // system-prompt (Identity / Persona domain). We still tolerate them
          // in the LLM response (passthrough on the type), but DON'T surface
          // them in the structured `details` shape — they would otherwise
          // leak back into the slim IllustrationCharacter overlay and the
          // hook's `details.personality` BC synthesise step.
          const details: CharacterVisualDetails = {
            appearance: rawDetails.appearance || rawDetails.aussehen || '',
            clothing: rawDetails.clothing || rawDetails.kleidung || '',
            distinctiveFeatures:
              rawDetails.distinctiveFeatures || rawDetails.besondereMerkmale || '',
            bodyType: rawDetails.bodyType || rawDetails.koerpertyp || undefined,
            heightCategory: validHeightCategories.includes(rawHeightCategory)
              ? (rawHeightCategory as CharacterVisualDetails['heightCategory'])
              : undefined,
          };

          // R37: strict gender + species at character root.
          // Defensive: accept loose LLM output but force onto the enum.
          const rawGender = typeof char.gender === 'string' ? char.gender.trim().toLowerCase() : '';
          const normalisedGender = rawGender.replace(/[^a-z]/g, '');
          let gender: ExtractedCharacter['gender'];
          if (normalisedGender === 'male' || normalisedGender === 'm') gender = 'male';
          else if (normalisedGender === 'female' || normalisedGender === 'f') gender = 'female';
          else if (normalisedGender === 'nonbinary' || normalisedGender === 'enby') gender = 'nonbinary';
          else if (validGenders.includes(normalisedGender as typeof validGenders[number]))
            gender = normalisedGender as ExtractedCharacter['gender'];
          else gender = 'unknown';

          const rawSpecies = typeof char.species === 'string' ? char.species.trim() : '';
          const species = rawSpecies && rawSpecies.toLowerCase() !== 'unknown' ? rawSpecies : undefined;

          return {
            id: (char.id as string) || uuidv4(),
            name: (char.name as string) || 'Unknown',
            gender,
            species,
            visualDescription:
              (char.visualDescription as string) || (char.visuelleBezeichnung as string) || '',
            details,
            source: this._source,
          } satisfies ExtractedCharacter;
        }
      );

      // Validate we got at least one character
      if (characters.length === 0) {
        throw new Error('No characters extracted from response');
      }

      // Enforce mode limits
      const maxCharacters = this._mode === 'protagonist-plus' ? 2 : 5;
      const limitedCharacters = characters.slice(0, maxCharacters);

      logger.info('[ExtractCharactersUnified] Successfully extracted characters', {
        context: 'createResult',
        metadata: {
          mode: this._mode,
          source: this._source,
          characterCount: limitedCharacters.length,
          characterNames: limitedCharacters.map((c) => c.name),
        },
      });

      return {
        generatedContent: content,
        characters: limitedCharacters,
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0, // Set by framework
        outputTokens: 0,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown';
      logger.error('[ExtractCharactersUnified] Failed to parse response — will retry if configured', {
        context: 'createResult',
        metadata: {
          mode: this._mode,
          error: errorMsg,
          contentPreview: content.substring(0, 300),
        },
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Character extraction failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this,
      // but the library's execute() completes normally so token usage is preserved.
      return {
        generatedContent: content,
        characters: [],
        model: this.modelConfig?.name || 'unknown',
        usedPrompt,
        thinking,
        inputTokens: 0, // Set by framework
        outputTokens: 0,
      };
    }
  }
}

// Singleton instance for convenience
export const extractCharactersUnifiedUseCase = new ExtractCharactersUnifiedUseCase();
