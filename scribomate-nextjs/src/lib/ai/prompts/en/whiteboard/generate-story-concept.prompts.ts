/**
 * English prompts for Whiteboard Story concept generation.
 *
 * Analyzes whiteboard conversation history and extracts a structured story concept.
 * Uses centralized JSON formatting rules for consistency.
 *
 * @module lib/ai/prompts/en/whiteboard/generate-story-concept.prompts
 */

import type { ConversationMessage } from '@/shared/types/whiteboard.types';
import { BookTypePromptBuilder } from '@/shared/utils/prompt-builder/book-type-prompt-builder';
import { getJsonFormattingText } from '../../types';
import { getConceptAgeGuidanceEn } from './concept-age-guidance';

// ============================================
// BOOK TYPE GUIDANCE
// ============================================

const BOOK_TYPE_GUIDANCE: Record<string, string> = {
  childrens_book: `BOOK TYPE: Children's Book
- Simple, clear language
- Positive resolution
- Age-appropriate themes
- Main character should be relatable for children
- Avoid dark or frightening elements`,

  young_adult: `BOOK TYPE: Young Adult
- More complex themes allowed
- Protagonist relatable to teenagers
- Can handle serious conflicts
- Authentic emotions and relationships`,

  novel: `BOOK TYPE: Novel
- Full literary freedom
- Complex character development
- Multiple plot lines possible
- Deep themes allowed`,
};

// ============================================
// JSON SCHEMA
// ============================================

const JSON_SCHEMA = `{
  "title": "Creative, fitting title",
  "genre": {
    "name": "Genre label (e.g. 'Urban Fantasy', 'Coming-of-Age Drama', 'Cozy Mystery')",
    "description": "1-2 sentences: what defines this genre, what conventions readers expect"
  },
  "plot": {
    "premise": "2-3 sentences summarizing the core idea",
    "keyMoments": [
      "Concrete plot element 1 — a specific scene/twist/object/endpoint from the brainstorming",
      "Concrete plot element 2",
      "... (3-15 items, all from the brainstorming, NOT invented)"
    ]
  },
  "setting": {
    "name": "Name of the place/world",
    "description": "Atmospheric description",
    "atmosphere": "Mood and feeling",
    "visualAesthetic": "Visual style of the world (e.g. 'medieval fantasy', 'futuristic sci-fi', 'underwater world')"
  },
  "narrativeStyle": {
    "tone": "Overall tone of the story (e.g. 'dark-melancholic with hopeful undertone')",
    "perspective": "Narrative perspective (e.g. 'First-person singular from the protagonist's POV', 'Third-person limited', 'First-person, alternating between Anna and Ben')",
    "narrativeTechnique": "Narrative technique (e.g. 'Linear chronological', 'In medias res with flashbacks', 'Episodic', 'Alternating POVs Anna/Ben')",
    "temporalStructure": "Temporal arrangement (e.g. 'Strictly chronological', 'Main timeline present, flashbacks to childhood')",
    "tense": "Tense (e.g. 'Past tense throughout', 'Present tense', 'Present-tense main, past-tense flashbacks')",
    "linguisticStyle": "Linguistic feel (e.g. 'modern-direct, youthful', 'archaic-flowery', 'precise-detached')",
    "sentenceComplexity": "Sentence-structure tendency (e.g. 'short, clear sentences', 'nested with subordinate clauses', 'varied')"
  },
  "writingGuidance": {
    "descriptionDensity": "Description density (e.g. 'sparse and dialogue-heavy', 'atmospherically dense in key scenes, sparse otherwise', 'consistently rich imagery')",
    "avoidances": "Negative list (e.g. 'no clichés, no graphic violence, no moralizing undertone, no kitsch')"
  },
  "mainCharacter": {
    "name": "Protagonist's name",
    "description": "Brief description",
    "traits": ["trait1", "trait2", "trait3"],
    "species": "Species/type (e.g. 'human', 'rabbit', 'dragon', 'cat')",
    "gender": "Gender (e.g. 'male', 'female', 'non-binary')",
    "appearance": "Brief visual description (hair, build, distinguishing features)",
    "speakingStyle": "How this character speaks (e.g. 'childlike-questioning, lots of exclamations', 'dry-ironic, terse', 'pathetic and image-rich')"
  },
  "supportingCharacters": [
    {
      "name": "Name",
      "role": "Role in the story",
      "description": "Brief description (same depth as mainCharacter.description)",
      "traits": ["trait1", "trait2"],
      "species": "Species/type",
      "gender": "Gender",
      "appearance": "Brief visual description",
      "speakingStyle": "How this supporting character speaks"
    }
  ],
  "sections": [
    { "index": 0, "title": "Section title", "outline": "2-3 sentences plot sketch" }
  ]
}`;

// ============================================
// SYSTEM MESSAGE
// ============================================

/**
 * Get the English system message for concept generation.
 *
 * @param bookType - Optional book type for type-specific guidance
 * @param targetAgeGroup - Optional age group for children's book age-specific guidance
 * @returns The English system message
 */
export function getSystemMessage(bookType?: string, targetAgeGroup?: string): string {
  const baseMessage = `You are an experienced author and story architect.

YOUR TASK:
Analyze the brainstorming conversation and extract a structured story concept.

IMPORTANT PRINCIPLES:
1. Stay true to the original vision from the conversation
2. Identify the common thread and core idea
3. Fill gaps creatively, but consistently with what was discussed
4. Structure the story into logical sections
5. Characters and setting must be derived from the conversation

QUALITY CRITERIA:
- Each section must have a clear narrative purpose
- The protagonist must be well-defined
- The setting must be atmospherically described
- The tone must fit the story

EXTRACTION RULES FOR CRITICAL FIELDS:

**plot.keyMoments** (3-15 items, REQUIRED):
- Identify ALL concrete plot elements the user explicitly mentioned in the conversation
- This includes: specific scenes, twists, objects (e.g. "the magic necklace"), encounters, endings, reveals
- Do NOT invent plot points — only what was actually in the brainstorming
- These elements MUST appear when sections are written; the LLM places them organically across the story

**narrativeStyle.narrativeTechnique + temporalStructure + perspective** (REQUIRED):
- Capture multi-POV explicitly: "Alternating POVs Anna/Ben" or "Single POV from the protagonist"
- Capture time jumps explicitly: "Main timeline present, flashbacks to childhood" or "Strictly linear chronological"
- If the user mentions no special structure: "Linear chronological" + "Single POV"

**narrativeStyle.tense** (REQUIRED):
- Pick the natural tense for the genre: fairy tale/novel → usually past, YA/contemporary → often present
- If flashbacks are mentioned in narrativeTechnique, describe that here too ("Present main, past-tense flashbacks")

**speakingStyle per character** (REQUIRED for mainCharacter and EVERY supportingCharacter):
- Describe how this character speaks: childlike, ironic, terse, pathetic, shy-questioning, etc.
- Derive from personality, age, role, and brainstorming hints
- Not all characters should sound the same — each needs their own style

**writingGuidance.avoidances** (REQUIRED):
- Negative list — what should NOT appear in the final text
- Examples: "no clichés, no graphic violence, no moralizing undertone"
- Derive from genre, audience, and conversation

NAMING (for characters and settings):
- IMPORTANT: If the conversation already contains names for characters, places, or the title, use them EXACTLY as given. Do not invent new names for already named elements.
- Only for still UNNAMED characters and places: Avoid "obvious" names - meaning whatever comes to mind first (e.g., Pip, Luna, Felix, Max for characters or Whispering Woods, Enchanted Forest, Moonlit Glade for places) and similarly predictable names.
- Use names from different cultures, unusual word creations, or surprising combinations.
- Internally consider 5 possible names and choose the most unusual one that still remains memorable.

Strictly follow this JSON structure:
${JSON_SCHEMA}

${getJsonFormattingText('en')}`;

  if (!bookType) {
    return baseMessage;
  }

  // Children's book: use age-specific guidance (replaces generic block)
  if (bookType === 'childrens_book') {
    return `${baseMessage}\n\n${getConceptAgeGuidanceEn(targetAgeGroup)}`;
  }

  if (!BOOK_TYPE_GUIDANCE[bookType]) {
    return baseMessage;
  }

  return `${baseMessage}\n\n${BOOK_TYPE_GUIDANCE[bookType]}`;
}

// ============================================
// BUILD USER MESSAGE
// ============================================

export interface ConceptPromptParams {
  conversationHistory: ConversationMessage[];
  bookType: string;
  sectionCount: number;
  targetAgeGroup?: string;
  /** Dialog density 0-100 (% dialogue vs narration) */
  dialogDensity?: number;
}

/**
 * Build the user message for concept generation.
 *
 * @param params - Parameters for building the prompt
 * @returns The formatted user message
 */
export function buildConceptUserMessage(params: ConceptPromptParams): string {
  const { conversationHistory, bookType, sectionCount, targetAgeGroup, dialogDensity } = params;

  // Format conversation history
  const formattedConversation = conversationHistory
    .map((msg) => `${msg.role === 'user' ? 'USER' : 'ASSISTANT'}: ${msg.content}`)
    .join('\n\n');

  // Build age group line (only for children's books with a selected age group)
  const ageGroupLine = (targetAgeGroup && bookType === 'childrens_book')
    ? `\n- Target age group: ${targetAgeGroup} years. Adjust language, themes, and complexity accordingly.`
    : '';

  const dialogLine = typeof dialogDensity === 'number'
    ? `\n- Dialogue density (planning): ~${dialogDensity}% dialogue vs. ~${100 - dialogDensity}% descriptive narration. Plan the sections so this balance is achievable (scenes with character interaction vs. setting/internal passages).`
    : '';

  return `## Brainstorming Conversation

${formattedConversation}

## Requirements

- Book type: ${BookTypePromptBuilder.getDisplayName(bookType as any, 'en')}${ageGroupLine}
- Number of sections: exactly ${sectionCount}${dialogLine}
- Language: English`;
}

export default {
  getSystemMessage,
  buildConceptUserMessage,
};
