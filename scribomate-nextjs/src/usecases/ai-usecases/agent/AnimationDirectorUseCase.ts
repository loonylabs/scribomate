/**
 * AnimationDirectorUseCase
 *
 * Chooses camera animations and transitions for moments that already have
 * fixed time windows (from the Scene Mapper). Duration is NOT decided here —
 * it's already determined by speech timing.
 *
 * This is Step 3 of the speech-aware video director pipeline:
 *   STT → Scene Mapper → **Animation Director** → Combine
 *
 * Reuses animation/transition rules from the original VideoDirectorUseCase
 * but REMOVES: animation variant rules, music mood rules, pacing notes,
 * and duration decisions.
 *
 * @since Speech-Aware Timeline Director v1.0
 */

import { EntityCreatorBaseUseCase, type BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import { animationDirectorOutputSchema } from '@/lib/api/schemas/agent.schemas';
import type { AnimationDirectorOutput } from '@/lib/services/agent/agent.types';

// =============================================================================
// Types
// =============================================================================

export interface AnimationDirectorMomentInput {
  id: string;
  sectionId: string;
  title: string;
  description: string;
  mood?: string;
  visualElements?: string[];
  /** Fixed duration from speech mapping — do not change */
  durationSeconds: number;
  /** Whether this is the first moment of a new section */
  isFirstInSection: boolean;
  /** Whether this is the last moment of a new section */
  isLastInSection: boolean;
  /** Whether this is the very first moment of the entire video */
  isStoryStart: boolean;
  /** Whether this is the very last moment of the entire video */
  isStoryEnd: boolean;
}

export interface AnimationDirectorInput {
  concept: string;
  genre: string;
  audience: string;
  bookType: string;
  moments: AnimationDirectorMomentInput[];
}

export interface AnimationDirectorResult extends BaseAIResult {
  generatedContent: string;
  animationOutput: AnimationDirectorOutput;
  model: string;
  usedPrompt: string;
  thinking?: string;
}

export interface AnimationDirectorRequest extends BaseEntityCreatorRequest {
  prompt: AnimationDirectorInput;
  bookLanguage?: Locale;
}

// =============================================================================
// UseCase
// =============================================================================

export class AnimationDirectorUseCase extends EntityCreatorBaseUseCase<
  AnimationDirectorRequest,
  AnimationDirectorResult
> {
  readonly useCase: UseCase = 'agent-animation-director';


  protected getEntityName(): string {
    return 'animation-director';
  }

  protected getFallbackSystemMessage(_locale: Locale): string {
    return getAnimationDirectorSystemMessage();
  }

  protected override getSystemMessage(_request?: AnimationDirectorRequest): string {
    return getAnimationDirectorSystemMessage();
  }

  protected override getUserTemplate(): (formattedPrompt: string) => string {
    return (formattedPrompt: string) => formattedPrompt;
  }

  protected formatUserMessage(prompt: AnimationDirectorInput): string {
    return buildAnimationDirectorUserMessage(prompt);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): AnimationDirectorResult {
    let animationOutput: AnimationDirectorOutput;

    try {
      const parsed = JSON.parse(content);
      const result = animationDirectorOutputSchema.safeParse(parsed);

      if (result.success) {
        animationOutput = result.data;
      } else {
        // Partial recovery: validate each moment individually and keep the valid ones.
        // A single bad transition type from the LLM should not discard all 9 moments.
        const rawMoments: unknown[] = Array.isArray(parsed?.moments) ? parsed.moments : [];
        const momentSchema = animationDirectorOutputSchema.shape.moments.element;
        const validMoments: AnimationDirectorOutput['moments'] = [];

        for (const raw of rawMoments) {
          const m = momentSchema.safeParse(raw);
          if (m.success) {
            validMoments.push(m.data);
          }
        }

        logger.warn('Animation Director output partially invalid — recovered valid moments', {
          context: this.constructor.name,
          metadata: {
            error: result.error.message,
            totalMoments: rawMoments.length,
            recoveredMoments: validMoments.length,
          },
        });

        animationOutput = { moments: validMoments };
      }
    } catch (error) {
      logger.error('Failed to parse Animation Director output', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          content: content.substring(0, 500),
        },
      });

      animationOutput = { moments: [] };
    }

    return {
      generatedContent: content,
      animationOutput,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

// =============================================================================
// Prompt Builders
// =============================================================================

function getAnimationDirectorSystemMessage(): string {
  return `You are a camera director for children's book videos.
You receive moments with FIXED durations (determined by speech timing). Your job: choose the best camera animation and transitions for each moment.

IMPORTANT: Duration is FIXED by speech mapping. Do NOT change it.

## ANIMATION RULES

### When to use each animation:
- **ken-burns**: DEFAULT for most scenes. Slow zoom + subtle pan. Calm, storytelling feel.
- **static**: Dialogue scenes, important revelations. Image stays still — focus on narration.
- **zoom-in**: Emotional close-ups, discoveries, dramatic moments. Draws viewer in.
- **zoom-out**: Establishing shots, endings, character falling asleep. Creates distance/overview.
- **pan-left/pan-right**: Journey scenes, movement through space. Character walking/traveling.
- **pan-up**: Upward movement — flying, growing, hope, aspiration.
- **pan-down**: Descending, falling, going to sleep, looking down at something.

### Animation speed:
- **slow**: Calm scenes (bedtime, peaceful moments)
- **medium**: Neutral scenes (conversation, exploration)
- **fast**: Action scenes (chase, battle, excitement)

## TRANSITION RULES

### Available transition types:
- **dissolve** (0.3-0.6s): Default. Smooth, nearly invisible blend.
- **crossfade** (0.3-0.5s): Alias for dissolve — use interchangeably.
- **fade-to-black** / **fade-black** (0.8-1.5s): Chapter endings, dramatic pauses, dark/serious moments.
- **dip-to-white** / **fade-white** (0.6-1.0s): Magical moments, memories, dreams, happy revelations.
- **iris-in** (1.0-1.5s): Story/chapter openings. Classic cinematic feel.
- **iris-out** (0.8-1.5s): Story/chapter endings. Scene closes like an eye.
- **wipe-right** (0.4-0.8s): Forward movement, journey, adventure. Character moves ahead.
- **wipe-left** (0.4-0.8s): Flashbacks, returning to a previous place.
- **blur** (0.6-1.0s): Falling asleep, waking up, entering or leaving a dream.

### Situation → Transition:
| Situation | Entry | Exit |
|-----------|-------|------|
| STORY START (first moment) | iris-in 1.2s | dissolve 0.4s |
| STORY END (last moment) | dissolve 0.4s | iris-out 1.5s |
| CHAPTER START (first in section) | fade-to-black 1.0s | dissolve 0.4s |
| CHAPTER END (last in section) | dissolve 0.4s | fade-to-black 1.0s |
| Normal clip (default) | dissolve 0.4s | dissolve 0.4s |
| Dream / memory sequence | dip-to-white 0.7s | dip-to-white 0.7s |
| Falling asleep | dissolve 0.4s | blur 1.0s |
| Waking up | blur 1.0s | dissolve 0.4s |
| Journey / movement forward | wipe-right 0.5s | dissolve 0.3s |
| Flashback / returning | wipe-left 0.5s | wipe-left 0.5s |
| Magical moment / reveal | dip-to-white 0.7s | dip-to-white 0.7s |

### Genre adjustments for chapter transitions:
- **Fantasy / fairy tale**: prefer dip-to-white over fade-to-black for chapter breaks
- **Adventure**: wipe-right for chapter breaks, shorter durations (0.4-0.6s)
- **Bedtime / calm**: fade-to-black only, slow durations (1.2-1.5s)
- **Humor / cartoon**: iris-in/iris-out for chapter breaks
- **Educational**: fade-to-black only, keep it simple and consistent

## OUTPUT FORMAT

Return ONLY valid JSON (no markdown, no code blocks):
{
  "moments": [
    {
      "momentId": "exact-moment-id",
      "sectionId": "exact-section-id",
      "animation": "ken-burns",
      "animationSpeed": "slow",
      "entryTransition": { "type": "crossfade", "durationSeconds": 0.5 },
      "exitTransition": { "type": "crossfade", "durationSeconds": 0.3 },
      "reasoning": "Brief explanation"
    }
  ]
}

CRITICAL: Use the EXACT momentId and sectionId values from the input. Do not generate new IDs.`;
}

function buildAnimationDirectorUserMessage(input: AnimationDirectorInput): string {
  const parts: string[] = [];

  parts.push(`## STORY OVERVIEW`);
  parts.push(`Concept: ${input.concept}`);
  parts.push(`Genre: ${input.genre}`);
  parts.push(`Audience: ${input.audience}`);
  parts.push(`Type: ${input.bookType}`);
  parts.push(`Total moments: ${input.moments.length}`);
  parts.push('');

  let currentSectionId = '';

  for (const moment of input.moments) {
    if (moment.sectionId !== currentSectionId) {
      currentSectionId = moment.sectionId;
      parts.push(`--- Section: ${moment.sectionId} ---`);
    }

    parts.push(`### Moment: "${moment.title}"`);
    parts.push(`Moment ID: ${moment.id}`);
    parts.push(`Section ID: ${moment.sectionId}`);
    parts.push(`Duration: ${moment.durationSeconds.toFixed(1)}s (FIXED)`);
    parts.push(`Description: ${moment.description}`);
    if (moment.mood) parts.push(`Mood: ${moment.mood}`);
    if (moment.visualElements?.length) {
      parts.push(`Visual elements: ${moment.visualElements.join(', ')}`);
    }
    if (moment.isStoryStart) parts.push(`** STORY START — use opening transition **`);
    if (moment.isStoryEnd) parts.push(`** STORY END — use closing transition **`);
    if (moment.isFirstInSection && !moment.isStoryStart) parts.push(`** First in section — use section entry transition **`);
    if (moment.isLastInSection && !moment.isStoryEnd) parts.push(`** Last in section — use section exit transition **`);
    parts.push('');
  }

  parts.push('## INSTRUCTIONS');
  parts.push('Choose animation and transitions for all moments. Return ONLY valid JSON.');

  return parts.join('\n');
}

export const animationDirectorUseCase = new AnimationDirectorUseCase();
