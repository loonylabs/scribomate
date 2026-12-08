/**
 * German Adaptive Ideation Prompts
 *
 * Central export for all German adaptive ideation prompt components.
 *
 * @module lib/ai/prompts/de/whiteboard/adaptive-ideation
 */

export {
  beiNullSystemMessageDe,
  loseIdeeSystemMessageDe,
  klareIdeeSystemMessageDe,
} from './personas';

export {
  DIVERSIFICATION_GUIDANCE_DE,
  TOPIC_AWARENESS_RULES_DE,
  READINESS_SCORE_GUIDANCE_DE,
  RESPONSE_FORMAT_DE,
  RESPONSE_FORMAT_LIGHT_DE,
  buildSmartOptionsRulesDe,
  formatConversationPhaseDe,
  formatConversationHistoryDe,
  formatWhiteboardContextDe,
  formatSlot3ModeDe,
} from './shared-rules';

import type { UserType } from '@/lib/ai/prompts/whiteboard/adaptive-ideation.messages';
import type { AdaptiveIdeationMode } from '@/lib/ai/prompts/whiteboard/adaptive-ideation.messages';
import type { WhiteboardSeriesContextData } from '@/lib/hooks/useWhiteboardSeriesContext';
import { ConversationMessage, WhiteboardContext } from '@/shared/types/whiteboard.types';
import { BookType } from '@/shared/config/book-types.config';
import {
  beiNullSystemMessageDe,
  loseIdeeSystemMessageDe,
  klareIdeeSystemMessageDe,
  beiNullPersonaCoreDe,
  beiNullReadinessScoreBlockDe,
  loseIdeePersonaCoreDe,
  loseIdeeReadinessScoreBlockDe,
  klareIdeePersonaCoreDe,
  klareIdeeReadinessScoreBlockDe,
} from './personas';
import {
  episodenEntwicklerSystemMessageDe,
  formatSeriesPremiseDe,
  EPISODE_DIVERSIFICATION_GUIDANCE_DE,
  EPISODE_READINESS_SCORE_GUIDANCE_DE,
} from './episode-persona';
import { getChildrensBookGuidanceDe } from './age-group-guidance';
import {
  DIVERSIFICATION_GUIDANCE_DE,
  READINESS_SCORE_GUIDANCE_DE,
  RESPONSE_FORMAT_DE,
  RESPONSE_FORMAT_LIGHT_DE,
  buildSmartOptionsRulesDe,
  formatConversationPhaseDe,
  formatConversationHistoryDe,
  formatWhiteboardContextDe,
  formatSlot3ModeDe,
} from './shared-rules';

const PERSONA_MESSAGES_DE: Record<UserType, string> = {
  no_idea: beiNullSystemMessageDe,
  vague_idea: loseIdeeSystemMessageDe,
  clear_idea: klareIdeeSystemMessageDe,
};

/**
 * Light persona variant for AI-to-AI pipeline calls — same persona core
 * and readiness scoring guidance, but without the SMART OPTIONS block.
 */
const PERSONA_MESSAGES_LIGHT_DE: Record<UserType, string> = {
  no_idea: `${beiNullPersonaCoreDe}${beiNullReadinessScoreBlockDe}`,
  vague_idea: `${loseIdeePersonaCoreDe}${loseIdeeReadinessScoreBlockDe}`,
  clear_idea: `${klareIdeePersonaCoreDe}${klareIdeeReadinessScoreBlockDe}`,
};

/**
 * BookType-specific guidance for adaptive ideation conversations (German)
 * Ensures AI tailors questions and suggestions to the appropriate audience
 */
const BOOK_TYPE_GUIDANCE_DE: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: KINDERBUCH (6-12 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PASSE DEINE FRAGEN UND VORSCHLÄGE AN:
- Frage nach kindgerechten Protagonisten (Kinder, Tiere, Fantasiewesen)
- Schlage positive Themen vor: Freundschaft, Mut, Familie, Abenteuer
- Fokussiere auf magische/fantastische Elemente die Kinder ansprechen
- Denke an einfache, klare Konflikte mit positivem Ausgang
- Integriere Humor und spielerische Situationen

VERMEIDE IN DEINEN VORSCHLÄGEN:
- Gewalt, Tod, Verlust (außer sehr sanft behandelt)
- Romantische Beziehungen oder komplexe Emotionen
- Dystopische oder düstere Szenarien
- Moralisch ambivalente Situationen
- Angsteinflößende Antagonisten

TONALITÄT DEINER ANTWORTEN:
- Warm, ermutigend, spielerisch
- Spannend aber nie beängstigend
- Wundervoll und fantasievoll
`,

  [BookType.YoungAdult]: `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: JUGENDBUCH (12-18 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PASSE DEINE FRAGEN UND VORSCHLÄGE AN:
- Frage nach Coming-of-Age Themen: Identität, Selbstfindung, erster Liebeskummer
- Schlage Protagonisten im Teenageralter mit authentischen Problemen vor
- Erkunde Freundschaft, Gruppendynamik, Außenseiter-Themen
- Denke an Spannung und Abenteuer mit emotionaler Tiefe
- Thematisiere Rebellion, eigene Wege finden, Gerechtigkeit

VERMEIDE IN DEINEN VORSCHLÄGEN:
- Explizite Gewalt oder sexuelle Inhalte
- Übermäßig düstere Aussichtslosigkeit
- Bevormundende oder belehrende Töne
- Zu kindliche oder zu erwachsene Themen

TONALITÄT DEINER ANTWORTEN:
- Authentisch und emotional
- Dynamisch und temporeich
- Respektvoll gegenüber der Zielgruppe
- Hoffnungsvoll trotz Konflikten
`,

  [BookType.Novel]: `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: ROMAN (Erwachsene)
═══════════════════════════════════════════════════════════════════════════════

ERLAUBT UND ERWÜNSCHT IN DEINEN VORSCHLÄGEN:
- Komplexe, mehrdimensionale Charaktere mit Fehlern
- Moralische Ambiguität und Grautöne
- Tiefgründige psychologische Themen
- Gesellschaftskritik und philosophische Fragen
- Romantik, intensive Emotionen, schwere Themen
- Düstere Szenarien, Tragödien
- Multiple Handlungsstränge und Perspektiven

KREATIVE FREIHEIT:
- Keine thematischen Einschränkungen
- Alle Genres von Literary Fiction bis Thriller
- Experimentelle Erzählformen willkommen

TONALITÄT DEINER ANTWORTEN:
- Literarisch anspruchsvoll
- Nuanciert und vielschichtig
- Kann provokativ und herausfordernd sein
`,
};

/**
 * Build STATIC system message for adaptive ideation (German)
 *
 * NOTE: showTopicSwitch was removed from this function to keep the system message
 * byte-stable across all requests. This enables Gemini implicit caching (prefix match).
 * The Slot 3 mode (topic-switch vs deepening) is now controlled via the USER message.
 *
 * @param userType - User persona type (no_idea, vague_idea, clear_idea)
 * @param bookType - Optional book type for tailored guidance
 * @param targetAgeGroup - Optional age group for children's book age-specific guidance
 * @param mode - 'full' for user-facing chat (with smartOptions), 'light' for
 *   AI-to-AI pipeline calls (skips the entire smartOptions slot-rules block,
 *   the persona's smartOptions sub-block, and uses the light response format).
 */
export function buildSystemMessageDe(
  userType: UserType,
  bookType?: BookType,
  targetAgeGroup?: string,
  mode: AdaptiveIdeationMode = 'full'
): string {
  const sections: string[] = [];

  // 1. Core persona instructions (user-type specific)
  // Light mode skips the persona's SMART OPTIONS sub-block.
  const personaSource = mode === 'light' ? PERSONA_MESSAGES_LIGHT_DE : PERSONA_MESSAGES_DE;
  sections.push(personaSource[userType] || personaSource.vague_idea);

  // 2. BookType-specific guidance (if provided)
  // For children's books: use age-specific guidance when targetAgeGroup is set
  if (bookType === BookType.ChildrensBook) {
    sections.push(getChildrensBookGuidanceDe(targetAgeGroup));
  } else if (bookType && BOOK_TYPE_GUIDANCE_DE[bookType]) {
    sections.push(BOOK_TYPE_GUIDANCE_DE[bookType]);
  }

  // 3. Diversification guidance (kept in both modes — drives conversation flow)
  sections.push(DIVERSIFICATION_GUIDANCE_DE);

  // 4. Smart options rules (full mode only — the largest single block, ~200 lines)
  if (mode !== 'light') {
    sections.push(buildSmartOptionsRulesDe());
  }

  // 5. Readiness score guidance (kept in both modes — pipelines depend on the score)
  sections.push(READINESS_SCORE_GUIDANCE_DE);

  // 6. Response format — light variant strips the smartOptions field from the JSON contract
  sections.push(mode === 'light' ? RESPONSE_FORMAT_LIGHT_DE : RESPONSE_FORMAT_DE);

  // 7. Language instruction
  sections.push(`\nKOMMUNIKATION: Ausschließlich auf Deutsch.\n`);

  return sections.join('\n');
}

/**
 * Build STATIC system message for episode brainstorming (German)
 * Replaces the generic system message when brainstorming a series episode.
 * Series DNA is embedded as premise at the top, not appended.
 *
 * NOTE: showTopicSwitch removed — controlled via user message for cache stability.
 *
 * @param mode - 'full' for user-facing chat, 'light' for AI-to-AI pipeline
 *   calls (skips the smartOptions slot-rules block, uses the light JSON contract).
 */
export function buildEpisodeSystemMessageDe(
  seriesContext: WhiteboardSeriesContextData,
  bookType?: BookType,
  targetAgeGroup?: string,
  mode: AdaptiveIdeationMode = 'full'
): string {
  const sections: string[] = [];

  // 1. Episode persona (no separate smartOptions sub-block to strip in light mode)
  sections.push(episodenEntwicklerSystemMessageDe);

  // 2. Series DNA as premise (at the top, not appended)
  sections.push(formatSeriesPremiseDe(seriesContext));

  // 3. BookType-specific guidance (if provided)
  // For children's books: use age-specific guidance when targetAgeGroup is set
  if (bookType === BookType.ChildrensBook) {
    sections.push(getChildrensBookGuidanceDe(targetAgeGroup));
  } else if (bookType && BOOK_TYPE_GUIDANCE_DE[bookType]) {
    sections.push(BOOK_TYPE_GUIDANCE_DE[bookType]);
  }

  // 4. Episode-specific diversification (replaces generic)
  sections.push(EPISODE_DIVERSIFICATION_GUIDANCE_DE);

  // 5. Smart options rules (full mode only)
  if (mode !== 'light') {
    sections.push(buildSmartOptionsRulesDe());
  }

  // 6. Episode-specific readiness score (replaces generic)
  sections.push(EPISODE_READINESS_SCORE_GUIDANCE_DE);

  // 7. Response format — light variant strips smartOptions
  sections.push(mode === 'light' ? RESPONSE_FORMAT_LIGHT_DE : RESPONSE_FORMAT_DE);

  // 8. Language instruction
  sections.push(`\nKOMMUNIKATION: Ausschließlich auf Deutsch.\n`);

  return sections.join('\n');
}

/**
 * Parameters for building user message
 */
export interface UserMessageParamsDe {
  currentMessage: string;
  conversationHistory: ConversationMessage[];
  context: WhiteboardContext;
  /** Controls Slot 3 mode — moved here from system message for cache stability */
  showTopicSwitch?: boolean;
  /** Light mode skips the Slot 3 mode indicator (no smartOptions are generated). */
  mode?: AdaptiveIdeationMode;
}

/**
 * Build DYNAMIC user message for adaptive ideation (German)
 *
 * Section order optimized for LLM cache prefix stability (Gemini implicit caching):
 * 1. Conversation history (grows by appending, prefix stays stable) → CACHED
 * 2. Whiteboard context (changes rarely, only on entity extraction) → SEMI-STABLE
 * 3. Current user message (new each turn) → DYNAMIC
 * 4. Slot 3 mode indicator (topic-switch vs deepening) → DYNAMIC (full mode only)
 * 5. Phase guidance (changes at message thresholds 4, 8) → DYNAMIC
 */
export function buildUserMessageDe(params: UserMessageParamsDe): string {
  const sections: string[] = [];

  // 1. Conversation history — at the TOP for cache prefix stability
  // All messages included (no slice), old messages stay, new ones append at bottom
  if (params.conversationHistory && params.conversationHistory.length > 0) {
    sections.push(formatConversationHistoryDe(params.conversationHistory));
  }

  // 2. Existing whiteboard context — semi-stable (changes only on entity extraction)
  if (params.context && Object.keys(params.context).length > 0) {
    sections.push(formatWhiteboardContextDe(params.context));
  }

  // 3. Current user message — new each turn
  sections.push(`\n# AKTUELLE NACHRICHT\n\n${params.currentMessage}`);

  // 4. Slot 3 mode indicator — controls topic-switch vs deepening behavior
  // Skipped in light mode (no smartOptions are generated, slot 3 is irrelevant).
  if (params.mode !== 'light') {
    sections.push(`\n${formatSlot3ModeDe(params.showTopicSwitch ?? false)}`);
  }

  // 5. Conversation phase guidance — at the BOTTOM (changes at message 4, 8)
  sections.push(formatConversationPhaseDe(params.conversationHistory?.length || 0));

  return sections.join('\n');
}
