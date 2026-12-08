/**
 * QualityGateUseCase
 *
 * Evaluates AI-generated content quality. Used by the Agent pipeline
 * to assess whether generated entities meet quality thresholds.
 *
 * @since AI Agent v1.0 (Story 2: Story Pipeline)
 */
import { EntityCreatorBaseUseCase, type BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

/**
 * Input for quality gate evaluation.
 * Passed as `prompt` in the request.
 */
export interface QualityGateInput {
  /** Type of entity being evaluated (e.g., 'genre', 'character', 'section-draft') */
  entityType: string;
  /** The generated content to evaluate (JSON stringified or text) */
  content: string;
  /** Story context (concept, genre, audience, etc.) for relevance checking */
  context: string;
  /** What to evaluate */
  criteria: string[];
}

/**
 * Quality gate evaluation result.
 */
export interface QualityGateResult extends BaseAIResult {
  generatedContent: string;
  score: number;
  reasoning: string;
  strengths: string[];
  weaknesses: string[];
  suggestion?: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
}

/**
 * Request interface for quality gate.
 */
export interface QualityGateRequest extends BaseEntityCreatorRequest {
  prompt: QualityGateInput;
  bookLanguage?: Locale;
}

export class QualityGateUseCase extends EntityCreatorBaseUseCase<
  QualityGateRequest,
  QualityGateResult
> {
  readonly useCase: UseCase = 'agent-quality-gate';


  protected getEntityName(): string {
    return 'quality-gate';
  }

  protected getFallbackSystemMessage(_locale: Locale): string {
    return `You are a strict children's book editor evaluating AI-generated content.
Score 1-10 based on:
- Creativity and originality (not generic)
- Age-appropriateness for the target audience
- Consistency with established story context
- Language quality (vivid, engaging, no repetition)
Be strict: only score 7+ if genuinely good.

Return JSON: {"score": N, "reasoning": "...", "strengths": [...], "weaknesses": [...], "suggestion": "..."}`;
  }

  /**
   * Override getSystemMessage to use our custom prompt (no PromptBuilderService template).
   */
  protected override getSystemMessage(_request?: QualityGateRequest): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  /**
   * Override getUserTemplate to skip template wrapping — we handle formatting ourselves.
   */
  protected override getUserTemplate(): (formattedPrompt: string) => string {
    return (formattedPrompt: string) => formattedPrompt;
  }

  /**
   * Format the quality gate evaluation request.
   */
  protected formatUserMessage(prompt: QualityGateInput): string {
    const { entityType, content, context, criteria } = prompt;

    return `## ENTITY TYPE
${entityType}

## CRITERIA
${criteria.join(', ')}

## STORY CONTEXT
${context}

## CONTENT TO EVALUATE
${content}

## INSTRUCTIONS
Evaluate the content above. Return JSON with: score (1-10), reasoning, strengths[], weaknesses[], suggestion (optional improvement hint).`;
  }

  /**
   * Parse the LLM response.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): QualityGateResult {
    let score = 5;
    let reasoning = '';
    let strengths: string[] = [];
    let weaknesses: string[] = [];
    let suggestion: string | undefined;

    try {
      const parsed = JSON.parse(content);
      score = Math.max(1, Math.min(10, Number(parsed.score) || 5));
      reasoning = parsed.reasoning || '';
      strengths = Array.isArray(parsed.strengths) ? parsed.strengths : [];
      weaknesses = Array.isArray(parsed.weaknesses) ? parsed.weaknesses : [];
      suggestion = parsed.suggestion;
    } catch (error) {
      logger.error('Failed to parse quality gate response', {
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
      reasoning,
      strengths,
      weaknesses,
      suggestion,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const qualityGateUseCase = new QualityGateUseCase();
