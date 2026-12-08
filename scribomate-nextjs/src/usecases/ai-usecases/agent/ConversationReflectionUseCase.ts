/**
 * ConversationReflectionUseCase
 *
 * Analyzes the agent's whiteboard conversation so far and generates
 * a strategic next user message. Tracks what story dimensions have
 * been covered and what's still missing.
 *
 * @since AI Agent v1.0 (Story 7: Whiteboard Story Mode)
 */
import { EntityCreatorBaseUseCase, type BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import type { ConversationMessage } from '@/shared/types/whiteboard.types';

/**
 * Input for conversation reflection.
 * Passed as `prompt` in the request.
 */
export interface ConversationReflectionInput {
  /** Full conversation history so far */
  conversationHistory: ConversationMessage[];
  /** Original user concept */
  concept: string;
  /** Current round number (1-based) */
  roundNumber: number;
  /** Total planned rounds */
  totalRounds: number;
  /** Readiness score from last adaptiveIdeation response */
  readinessScore: number;
  /** Book type for context */
  bookType: string;
}

/**
 * Conversation reflection result.
 */
export interface ConversationReflectionResult extends BaseAIResult {
  generatedContent: string;
  /** What has been covered in the conversation so far */
  coveredTopics: string[];
  /** What's still missing or underdeveloped */
  missingTopics: string[];
  /** Strategic goal for the next message */
  nextGoal: string;
  /** The actual user message to send next */
  nextMessage: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
}

/**
 * Request interface for conversation reflection.
 */
export interface ConversationReflectionRequest extends BaseEntityCreatorRequest {
  prompt: ConversationReflectionInput;
  bookLanguage?: Locale;
}

export class ConversationReflectionUseCase extends EntityCreatorBaseUseCase<
  ConversationReflectionRequest,
  ConversationReflectionResult
> {
  readonly useCase: UseCase = 'agent-conversation-reflection';


  protected getEntityName(): string {
    return 'conversation-reflection';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    if (locale === 'de') {
      return SYSTEM_PROMPT_DE;
    }
    return SYSTEM_PROMPT_EN;
  }

  protected override getSystemMessage(_request?: ConversationReflectionRequest): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  protected override getUserTemplate(): (formattedPrompt: string) => string {
    return (formattedPrompt: string) => formattedPrompt;
  }

  protected formatUserMessage(prompt: ConversationReflectionInput): string {
    const { conversationHistory, concept, roundNumber, totalRounds, readinessScore, bookType } = prompt;

    const conversationText = conversationHistory
      .map((m) => `[${m.role.toUpperCase()}]: ${m.content}`)
      .join('\n\n');

    return `## ORIGINAL CONCEPT
${concept}

## BOOK TYPE
${bookType}

## CONVERSATION (${conversationHistory.length} messages)
${conversationText}

## STATUS
Round: ${roundNumber}/${totalRounds}
Readiness Score: ${readinessScore.toFixed(2)}

## INSTRUCTIONS
Analyze the conversation. Return JSON:
{"coveredTopics": [...], "missingTopics": [...], "nextGoal": "...", "nextMessage": "..."}`;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): ConversationReflectionResult {
    let coveredTopics: string[] = [];
    let missingTopics: string[] = [];
    let nextGoal = '';
    let nextMessage = '';

    try {
      const parsed = JSON.parse(content);
      coveredTopics = Array.isArray(parsed.coveredTopics) ? parsed.coveredTopics : [];
      missingTopics = Array.isArray(parsed.missingTopics) ? parsed.missingTopics : [];
      nextGoal = parsed.nextGoal || '';
      nextMessage = parsed.nextMessage || '';
    } catch (error) {
      logger.error('Failed to parse conversation reflection response', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          content: content.substring(0, 200),
        },
      });
      // Fallback: use the raw content as the next message
      nextMessage = content;
      nextGoal = 'Continue conversation';
    }

    return {
      generatedContent: content,
      coveredTopics,
      missingTopics,
      nextGoal,
      nextMessage,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

// =============================================================================
// SYSTEM PROMPTS
// =============================================================================

const SYSTEM_PROMPT_EN = `You are a creative writing strategist guiding a brainstorming conversation about a children's book.

Your job: analyze the conversation so far and craft the NEXT user message that will develop the story idea further.

## STORY DIMENSIONS TO TRACK

1. **Characters** — Who is the protagonist? Supporting cast? Personality traits?
2. **Setting** — Where and when does it take place? What's the world like?
3. **Conflict** — What's the central problem or challenge?
4. **Emotional arc** — What feelings should the reader experience?
5. **Tone** — Serious, playful, magical, adventurous?
6. **Story structure** — Beginning hook, middle conflict, ending resolution?

## STRATEGY BY ROUND

- **Round 1-2**: Explore broadly — ask about characters, setting, mood. Build on what the AI suggested.
- **Round 3-4**: Deepen — refine the conflict, develop character relationships, flesh out the world.
- **Round 5+**: Converge — confirm details, tie up loose threads, ensure all dimensions are covered.

## MESSAGE GUIDELINES

- The message should feel NATURAL — like a person brainstorming with an AI, not filling in a form.
- Build on what the AI just suggested. Reference specific ideas from the last response.
- If the AI proposed something great, enthusiastically expand on it.
- If something is missing, gently steer toward it with a natural question or suggestion.
- Keep messages 2-4 sentences. Conversational, not formal.

## OUTPUT FORMAT

Return JSON with this exact structure:
{
  "coveredTopics": ["characters", "setting"],
  "missingTopics": ["conflict", "emotional arc", "tone", "story structure"],
  "nextGoal": "Explore the central conflict and what the protagonist must overcome",
  "nextMessage": "I love the idea of the crystal forest! What if Spark has to cross it to find something important? Maybe there's a challenge or obstacle that tests their courage..."
}`;

const SYSTEM_PROMPT_DE = `Du bist ein kreativer Schreib-Stratege, der ein Brainstorming-Gespraech ueber ein Kinderbuch leitet.

Deine Aufgabe: Analysiere das bisherige Gespraech und formuliere die NAECHSTE User-Nachricht, die die Story-Idee weiterentwickelt.

## STORY-DIMENSIONEN ZUM VERFOLGEN

1. **Figuren** — Wer ist die Hauptfigur? Nebenfiguren? Charaktereigenschaften?
2. **Setting** — Wo und wann spielt es? Wie sieht die Welt aus?
3. **Konflikt** — Was ist das zentrale Problem oder die Herausforderung?
4. **Emotionaler Bogen** — Welche Gefuehle soll der Leser erleben?
5. **Ton** — Ernst, verspielt, magisch, abenteuerlich?
6. **Story-Struktur** — Anfangshaken, mittlerer Konflikt, Aufloesung?

## STRATEGIE NACH RUNDE

- **Runde 1-2**: Breit erkunden — nach Figuren, Setting, Stimmung fragen. Auf KI-Vorschlaege aufbauen.
- **Runde 3-4**: Vertiefen — Konflikt verfeinern, Beziehungen entwickeln, Welt ausbauen.
- **Runde 5+**: Konvergieren — Details bestaetigen, lose Enden zusammenfuehren.

## NACHRICHTEN-RICHTLINIEN

- Die Nachricht soll NATUERLICH klingen — wie ein Mensch, der mit einer KI brainstormt.
- Auf spezifische Ideen aus der letzten KI-Antwort eingehen.
- Wenn die KI etwas Tolles vorgeschlagen hat, begeistert darauf aufbauen.
- Wenn etwas fehlt, sanft mit einer natuerlichen Frage oder einem Vorschlag dahin lenken.
- Nachrichten 2-4 Saetze lang. Gespraechig, nicht formal.

## AUSGABEFORMAT

Gib JSON mit dieser exakten Struktur zurueck:
{
  "coveredTopics": ["Figuren", "Setting"],
  "missingTopics": ["Konflikt", "Emotionaler Bogen", "Ton", "Story-Struktur"],
  "nextGoal": "Den zentralen Konflikt und die Herausforderung der Hauptfigur erkunden",
  "nextMessage": "Ich finde die Idee mit dem Kristallwald toll! Was waere, wenn Funke ihn durchqueren muss, um etwas Wichtiges zu finden? Vielleicht gibt es eine Herausforderung, die seinen Mut auf die Probe stellt..."
}`;

export const conversationReflectionUseCase = new ConversationReflectionUseCase();
