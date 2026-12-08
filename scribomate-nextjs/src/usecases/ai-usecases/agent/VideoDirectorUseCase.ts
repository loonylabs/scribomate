/**
 * VideoDirectorUseCase
 *
 * The creative decision-maker for the agent pipeline.
 * Receives the full story context + all moments + estimated audio durations
 * and returns a complete video editing plan: per-moment animation, transition,
 * duration, and animation variant decisions.
 *
 * Uses a single large LLM call with comprehensive filmmaking rules encoded
 * in the system prompt. Output is structured JSON validated via Zod.
 *
 * @since AI Agent v1.0 (Story 4: Video Director)
 */
import { EntityCreatorBaseUseCase, type BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import { videoDirectorOutputSchema } from '@/lib/api/schemas/agent.schemas';
import type { VideoDirectorOutput } from '@/lib/services/agent/agent.types';

// =============================================================================
// Types
// =============================================================================

/**
 * Input for the Video Director.
 * Passed as `prompt` in the request.
 */
export interface VideoDirectorInput {
  /** Book concept */
  concept: string;
  /** Genre name */
  genre: string;
  /** Target audience description */
  audience: string;
  /** Book type */
  bookType: string;
  /** All sections with moments */
  sections: VideoDirectorSectionInput[];
}

export interface VideoDirectorSectionInput {
  id: string;
  title: string;
  /** Brief content summary (not full text — too long) */
  contentSummary: string;
  /** Estimated audio duration in seconds (from word count) */
  estimatedAudioDurationSeconds: number;
  /** Moments extracted from this section */
  moments: VideoDirectorMomentInput[];
}

export interface VideoDirectorMomentInput {
  id: string;
  title: string;
  description: string;
  mood?: string;
  visualElements?: string[];
}

/**
 * Result from the Video Director.
 */
export interface VideoDirectorResult extends BaseAIResult {
  generatedContent: string;
  directorOutput: VideoDirectorOutput;
  model: string;
  usedPrompt: string;
  thinking?: string;
}

/**
 * Request interface for Video Director.
 */
export interface VideoDirectorRequest extends BaseEntityCreatorRequest {
  prompt: VideoDirectorInput;
  bookLanguage?: Locale;
}

// =============================================================================
// UseCase
// =============================================================================

export class VideoDirectorUseCase extends EntityCreatorBaseUseCase<
  VideoDirectorRequest,
  VideoDirectorResult
> {
  readonly useCase: UseCase = 'agent-video-director';

  protected getEntityName(): string {
    return 'video-director';
  }

  protected getFallbackSystemMessage(_locale: Locale): string {
    return getVideoDirectorSystemMessage();
  }

  protected override getSystemMessage(_request?: VideoDirectorRequest): string {
    return getVideoDirectorSystemMessage();
  }

  protected override getUserTemplate(): (formattedPrompt: string) => string {
    return (formattedPrompt: string) => formattedPrompt;
  }

  protected formatUserMessage(prompt: VideoDirectorInput): string {
    return buildVideoDirectorUserMessage(prompt);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): VideoDirectorResult {
    let directorOutput: VideoDirectorOutput;

    try {
      const parsed = JSON.parse(content);
      directorOutput = videoDirectorOutputSchema.parse(parsed);
    } catch (error) {
      logger.error('Failed to parse Video Director output', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          content: content.substring(0, 500),
        },
      });

      // Fallback: return minimal valid output
      directorOutput = {
        moments: [],
        musicMoods: [],
        pacingNotes: 'Failed to parse director output.',
      };
    }

    return {
      generatedContent: content,
      directorOutput,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

// =============================================================================
// Prompt Builders
// =============================================================================

function getVideoDirectorSystemMessage(): string {
  return `You are an experienced children's book video director.
You receive a complete story with scenes/moments and estimated audio durations.
Your job: create a professional video editing plan for a YouTube children's book video.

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

### Between clips in the SAME section:
- **crossfade** (0.3-0.5s): Default. Smooth, unnoticeable.
- **dissolve** (0.5-0.8s): Time passing within scene, dream-like.

### Between DIFFERENT sections (chapter change):
- **fade-to-black** (0.8-1.2s): Classic chapter end. Dramatic pause.
- **iris-out** (0.8-1.0s): Cartoon/classic children's film ending.
- **dip-to-white** (0.6-1.0s): Magical transition, memory, dream.
- **wipe-right** (0.5-0.8s): Playful scene change (adventure stories).

### At STORY START (first moment):
- Entry: **iris-in** (1.0-1.5s) or **fade-to-black** reversed.

### At STORY END (last moment):
- Exit: **iris-out** (1.0-1.5s) or **fade-to-black** (1.5-2.0s).

## PACING RULES

- Minimum clip duration: 2.5 seconds (children need time to process)
- Maximum clip duration: 8.0 seconds (attention span)
- Action scenes: shorter clips (2.5-4.0s)
- Calm scenes: longer clips (5.0-7.0s)
- Try to align clip durations so they fill the section's estimated audio duration
- If a section has estimatedAudioDuration of 45s and 4 moments: ~11s per moment area

## ANIMATION VARIANT RULES

Animation variants create a sequence of 2-4 images showing gradual change.
Use SPARINGLY — only when a static image cannot capture the moment:

- **Emotion change**: Character's expression shifts (happy → sad, scared → brave)
- **Transformation**: Something changes form (caterpillar → butterfly, day → night)
- **Movement sequence**: A key action in steps (door opening, flower blooming)
- **NOT for**: Establishing shots, dialogue, simple scenes

When specifying variant prompts:
- Start prompt: describe the STARTING visual state
- End prompt: describe the ENDING visual state
- Keep both prompts consistent with the existing illustration style
- 2 images: simple change | 3 images: moderate progression | 4 images: detailed sequence

Set animationVariant to null for moments that don't need variants.

## OUTPUT FORMAT

Return ONLY valid JSON (no markdown, no code blocks) with this exact structure:
{
  "moments": [
    {
      "momentId": "exact-moment-id-from-input",
      "sectionId": "exact-section-id-from-input",
      "clip": {
        "animation": "ken-burns",
        "animationSpeed": "slow",
        "durationSeconds": 5.5,
        "entryTransition": { "type": "crossfade", "durationSeconds": 0.5 },
        "exitTransition": { "type": "crossfade", "durationSeconds": 0.3 }
      },
      "animationVariant": null,
      "reasoning": "Brief explanation for the choices"
    },
    {
      "momentId": "another-moment-id",
      "sectionId": "section-id",
      "clip": {
        "animation": "zoom-in",
        "animationSpeed": "medium",
        "durationSeconds": 6.0,
        "entryTransition": { "type": "crossfade", "durationSeconds": 0.5 },
        "exitTransition": { "type": "crossfade", "durationSeconds": 0.5 }
      },
      "animationVariant": {
        "needed": true,
        "startPrompt": "A sad dragon sitting alone in the rain",
        "endPrompt": "The dragon smiling surrounded by friends under sunshine",
        "numberOfImages": 3,
        "reasoning": "Emotion change from sad to happy needs visual progression"
      },
      "reasoning": "Zoom-in draws focus on the emotional transformation"
    }
  ],
  "musicMoods": [
    { "sectionId": "section-id", "mood": "soft-magical", "intensity": "low" }
  ],
  "pacingNotes": "Overall pacing observations."
}

IMPORTANT: animationVariant must be either null OR an object with exactly these fields:
{ "needed": true, "startPrompt": "...", "endPrompt": "...", "numberOfImages": 2|3|4, "reasoning": "..." }

CRITICAL: Use the EXACT momentId and sectionId values from the input. Do not generate new IDs.`;
}

function buildVideoDirectorUserMessage(input: VideoDirectorInput): string {
  const parts: string[] = [];

  parts.push(`## STORY OVERVIEW`);
  parts.push(`Concept: ${input.concept}`);
  parts.push(`Genre: ${input.genre}`);
  parts.push(`Audience: ${input.audience}`);
  parts.push(`Type: ${input.bookType}`);
  parts.push(`Total sections: ${input.sections.length}`);
  parts.push('');

  const totalMoments = input.sections.reduce((sum, s) => sum + s.moments.length, 0);
  parts.push(`Total moments: ${totalMoments}`);
  parts.push('');

  for (const [sectionIndex, section] of input.sections.entries()) {
    parts.push(`## SECTION ${sectionIndex + 1}/${input.sections.length}: "${section.title}"`);
    parts.push(`Section ID: ${section.id}`);
    parts.push(`Estimated audio: ${section.estimatedAudioDurationSeconds}s`);
    parts.push(`Content summary: ${section.contentSummary}`);
    parts.push(`Moments: ${section.moments.length}`);
    parts.push('');

    for (const [momentIndex, moment] of section.moments.entries()) {
      parts.push(`### Moment ${momentIndex + 1}: "${moment.title}"`);
      parts.push(`Moment ID: ${moment.id}`);
      parts.push(`Description: ${moment.description}`);
      if (moment.mood) parts.push(`Mood: ${moment.mood}`);
      if (moment.visualElements?.length) {
        parts.push(`Visual elements: ${moment.visualElements.join(', ')}`);
      }
      parts.push('');
    }
  }

  parts.push('## INSTRUCTIONS');
  parts.push('Create a complete video editing plan for all moments above.');
  parts.push('Return ONLY valid JSON matching the specified output format.');

  return parts.join('\n');
}

export const videoDirectorUseCase = new VideoDirectorUseCase();
