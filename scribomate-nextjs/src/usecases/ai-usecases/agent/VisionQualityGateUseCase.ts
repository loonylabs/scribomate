/**
 * VisionQualityGateUseCase
 *
 * Evaluates generated image prompts for quality and consistency with
 * the intended scene. Uses text-based evaluation (not multimodal) to assess
 * whether the optimized TTI prompt accurately represents the moment description,
 * maintains style consistency, and is age-appropriate.
 *
 * Future enhancement: Add actual image evaluation via multimodal LLM input.
 *
 * @since AI Agent v1.0 (Story 3: Illustration Pipeline)
 */
import { EntityCreatorBaseUseCase, type BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

/**
 * Input for vision quality gate evaluation.
 * Passed as `prompt` in the request.
 */
export interface VisionQualityGateInput {
  /** The optimized TTI prompt that was used to generate the image */
  generatedPrompt: string;
  /** What the image should depict (from moment extraction) */
  momentDescription: string;
  /** Visual elements that should be present */
  visualElements: string[];
  /** Expected mood/atmosphere */
  mood: string;
  /** Story context (genre, audience) */
  storyContext: string;
}

/**
 * Vision quality gate evaluation result.
 */
export interface VisionQualityGateResult extends BaseAIResult {
  generatedContent: string;
  /** Overall score (1-10) */
  score: number;
  /** Does the prompt match the scene description? (1-10) */
  sceneMatch: number;
  /** Does it incorporate the style tags? (1-10) */
  styleConsistency: number;
  /** Is it specific enough for TTI (no vague/generic descriptions)? (1-10) */
  promptSpecificity: number;
  /** Is it suitable for children? (1-10) */
  ageAppropriate: number;
  /** Reasoning for the scores */
  reasoning: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
}

/**
 * Request interface for vision quality gate.
 */
export interface VisionQualityGateRequest extends BaseEntityCreatorRequest {
  prompt: VisionQualityGateInput;
  bookLanguage?: Locale;
}

export class VisionQualityGateUseCase extends EntityCreatorBaseUseCase<
  VisionQualityGateRequest,
  VisionQualityGateResult
> {
  readonly useCase: UseCase = 'agent-vision-quality-gate';


  protected getEntityName(): string {
    return 'vision-quality-gate';
  }

  protected getFallbackSystemMessage(_locale: Locale): string {
    return `You are evaluating an AI-generated image prompt for a children's book illustration.
You receive the optimized TTI prompt and the original scene it should depict.
Your job: assess whether the prompt will produce a good, accurate illustration.

Rate each dimension 1-10:
1. Scene Match: Does the prompt accurately describe what the moment needs?
2. Style Consistency: Does it maintain a consistent visual style?
3. Prompt Specificity: Is it specific enough (concrete details, not vague/generic)?
4. Age-Appropriate: Is the described scene suitable for children aged 4-8?

Overall score = weighted average (scene 40%, style 20%, specificity 25%, age 15%).
Be strict: only score 7+ if the prompt is genuinely well-crafted.

Return JSON: {"score": N, "sceneMatch": N, "styleConsistency": N, "promptSpecificity": N, "ageAppropriate": N, "reasoning": "..."}`;
  }

  protected override getSystemMessage(_request?: VisionQualityGateRequest): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  protected override getUserTemplate(): (formattedPrompt: string) => string {
    return (formattedPrompt: string) => formattedPrompt;
  }

  protected formatUserMessage(prompt: VisionQualityGateInput): string {
    const { generatedPrompt, momentDescription, visualElements, mood, storyContext } = prompt;

    return `## INTENDED SCENE
${momentDescription}

## VISUAL ELEMENTS THAT SHOULD BE PRESENT
${visualElements.length > 0 ? visualElements.join(', ') : '(none specified)'}

## EXPECTED MOOD
${mood || '(not specified)'}

## STORY CONTEXT
${storyContext}

## GENERATED TTI PROMPT TO EVALUATE
${generatedPrompt}

## INSTRUCTIONS
Evaluate the TTI prompt above against the intended scene. Return JSON with: score (1-10, weighted average), sceneMatch (1-10), styleConsistency (1-10), promptSpecificity (1-10), ageAppropriate (1-10), reasoning (brief explanation).

Note: Style tags are no longer used. Evaluate style consistency based on overall visual coherence.`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): VisionQualityGateResult {
    let score = 5;
    let sceneMatch = 5;
    let styleConsistency = 5;
    let promptSpecificity = 5;
    let ageAppropriate = 8; // default high for children's content
    let reasoning = '';

    try {
      const parsed = JSON.parse(content);
      sceneMatch = Math.max(1, Math.min(10, Number(parsed.sceneMatch) || 5));
      styleConsistency = Math.max(1, Math.min(10, Number(parsed.styleConsistency) || 5));
      promptSpecificity = Math.max(1, Math.min(10, Number(parsed.promptSpecificity) || 5));
      ageAppropriate = Math.max(1, Math.min(10, Number(parsed.ageAppropriate) || 8));
      reasoning = parsed.reasoning || '';

      // Calculate weighted average if not provided
      score = Number(parsed.score) || 0;
      if (!score) {
        score = Math.round(
          sceneMatch * 0.4 + styleConsistency * 0.2 + promptSpecificity * 0.25 + ageAppropriate * 0.15
        );
      }
      score = Math.max(1, Math.min(10, score));
    } catch (error) {
      logger.error('Failed to parse vision quality gate response', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          content: content.substring(0, 200),
        },
      });
    }

    return {
      generatedContent: content,
      score,
      sceneMatch,
      styleConsistency,
      promptSpecificity,
      ageAppropriate,
      reasoning,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const visionQualityGateUseCase = new VisionQualityGateUseCase();
