/**
 * SceneMapperUseCase
 *
 * Maps sentences (with STT timestamps) to visual moments based on content matching.
 * Each sentence is assigned to the moment whose description best matches the
 * sentence content. Moments are assigned in order — no reordering.
 *
 * Input: sections with sentence-level timestamps + moment descriptions
 * Output: per-moment time range assignments (speechStart/End seconds)
 *
 * This is Step 2 of the speech-aware video director pipeline:
 *   STT → **Scene Mapper** → Animation Director → Combine
 *
 * @since Speech-Aware Timeline Director v1.0
 */

import { EntityCreatorBaseUseCase, type BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import { sceneMapperOutputSchema } from '@/lib/api/schemas/agent.schemas';
import type { SceneMapperOutput } from '@/lib/services/agent/agent.types';

// =============================================================================
// Types
// =============================================================================

export interface SceneMapperSentenceInput {
  index: number;
  text: string;
  startSeconds: number;
  endSeconds: number;
}

export interface SceneMapperMomentInput {
  id: string;
  title: string;
  description: string;
}

export interface SceneMapperSectionInput {
  id: string;
  title: string;
  sentences: SceneMapperSentenceInput[];
  moments: SceneMapperMomentInput[];
}

export interface SceneMapperInput {
  sections: SceneMapperSectionInput[];
}

export interface SceneMapperResult extends BaseAIResult {
  generatedContent: string;
  sceneMapping: SceneMapperOutput;
  model: string;
  usedPrompt: string;
  thinking?: string;
}

export interface SceneMapperRequest extends BaseEntityCreatorRequest {
  prompt: SceneMapperInput;
  bookLanguage?: Locale;
}

// =============================================================================
// UseCase
// =============================================================================

export class SceneMapperUseCase extends EntityCreatorBaseUseCase<
  SceneMapperRequest,
  SceneMapperResult
> {
  readonly useCase: UseCase = 'agent-scene-mapper';


  protected getEntityName(): string {
    return 'scene-mapper';
  }

  protected getFallbackSystemMessage(_locale: Locale): string {
    return getSceneMapperSystemMessage();
  }

  protected override getSystemMessage(_request?: SceneMapperRequest): string {
    return getSceneMapperSystemMessage();
  }

  protected override getUserTemplate(): (formattedPrompt: string) => string {
    return (formattedPrompt: string) => formattedPrompt;
  }

  protected formatUserMessage(prompt: SceneMapperInput): string {
    return buildSceneMapperUserMessage(prompt);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): SceneMapperResult {
    let sceneMapping: SceneMapperOutput;

    try {
      const parsed = JSON.parse(content);
      sceneMapping = sceneMapperOutputSchema.parse(parsed);
    } catch (error) {
      logger.error('Failed to parse Scene Mapper output', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          content: content.substring(0, 500),
        },
      });

      sceneMapping = { mappings: [] };
    }

    return {
      generatedContent: content,
      sceneMapping,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

// =============================================================================
// Prompt Builders
// =============================================================================

function getSceneMapperSystemMessage(): string {
  return `You are a scene mapper for children's book videos.

You receive sections of a story. Each section has:
- A list of SENTENCES with their speech timestamps (from TTS audio)
- A list of visual MOMENTS (images) that illustrate the section

Your job: Assign each sentence to the visual moment it best matches.

## RULES

1. **Order preservation**: Sentences are assigned in order. If sentence 3 goes to moment B, then sentence 4 cannot go to moment A.
2. **Every moment gets at least one sentence**: No moment should be left without sentences.
3. **Every sentence is assigned exactly once**: No gaps, no duplicates.
4. **Content matching**: Assign sentences to the moment whose description best matches the sentence content.
5. **speechStartSeconds / speechEndSeconds**: Set from the first/last assigned sentence's timestamps.

## OUTPUT FORMAT

Return ONLY valid JSON (no markdown, no code blocks):
{
  "mappings": [
    {
      "momentId": "exact-moment-id",
      "sectionId": "exact-section-id",
      "sentenceIndices": [0, 1, 2],
      "speechStartSeconds": 0.0,
      "speechEndSeconds": 5.2,
      "reasoning": "Brief explanation"
    }
  ]
}

CRITICAL: Use the EXACT momentId and sectionId values from the input. Do not generate new IDs.`;
}

function buildSceneMapperUserMessage(input: SceneMapperInput): string {
  const parts: string[] = [];

  for (const [sectionIndex, section] of input.sections.entries()) {
    parts.push(`## SECTION ${sectionIndex + 1}: "${section.title}"`);
    parts.push(`Section ID: ${section.id}`);
    parts.push('');

    parts.push(`### Sentences (${section.sentences.length}):`);
    for (const sentence of section.sentences) {
      parts.push(
        `[${sentence.index}] (${sentence.startSeconds.toFixed(2)}s - ${sentence.endSeconds.toFixed(2)}s): "${sentence.text}"`
      );
    }
    parts.push('');

    parts.push(`### Moments (${section.moments.length}):`);
    for (const [mIdx, moment] of section.moments.entries()) {
      parts.push(`Moment ${mIdx + 1} — ID: ${moment.id}`);
      parts.push(`  Title: "${moment.title}"`);
      parts.push(`  Description: ${moment.description}`);
    }
    parts.push('');
  }

  parts.push('## INSTRUCTIONS');
  parts.push('Assign every sentence to a moment. Return ONLY valid JSON.');

  return parts.join('\n');
}

export const sceneMapperUseCase = new SceneMapperUseCase();
