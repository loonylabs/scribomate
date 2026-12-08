/**
 * English Story Preview Generation Prompts
 *
 * Localized prompt templates for full story preview generation.
 * Generates StoryCard + Blurb + Title + Readiness Feedback.
 *
 * @module lib/ai/prompts/en/whiteboard/generate-story-preview.prompts
 */

import { BookType } from '@/shared/config/book-types.config';

/**
 * Type-specific guidance for Story Preview in English
 */
const TYPE_SPECIFIC_PROMPTS_EN: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## BOOK TYPE: CHILDREN'S BOOK (6-12 years)

CHARACTERS:
- Age-appropriate protagonists (children, animals, fantasy creatures)
- Clear roles: Hero, Helper, (gentle) Antagonist
- Emphasize positive traits

RELATIONSHIPS:
- Friendship, family, teamwork
- No romantic relationships
- Helpful, supportive, sometimes playful

CONFLICTS:
- Adventurous but never scary
- Solvable through courage, cleverness, unity
- Positive resolution implied

TITLE STYLE:
- Playful, curiosity-inducing
- May contain alliteration or wordplay
- Age-appropriate language
`,

  [BookType.YoungAdult]: `
## BOOK TYPE: YOUNG ADULT (12-18 years)

CHARACTERS:
- Teenage protagonists with authentic problems
- More complex personalities allowed
- Identification figures

RELATIONSHIPS:
- Friendship, first love, family conflict
- Rivalries and group dynamics
- Mentor-student relationships

CONFLICTS:
- Coming-of-age themes
- Identity questions, self-discovery
- Social injustice

TITLE STYLE:
- Emotional, direct
- Can be mysterious or provocative
- Captures the zeitgeist
`,

  [BookType.Novel]: `
## BOOK TYPE: NOVEL (Adults)

CHARACTERS:
- Multi-dimensional with strengths and weaknesses
- Moral gray areas allowed
- Deep motivations

RELATIONSHIPS:
- All types of relationships possible
- Complex dynamics
- Betrayal, loyalty, obsession

CONFLICTS:
- Psychologically profound
- Social/political themes possible
- Moral dilemmas

TITLE STYLE:
- Literarily sophisticated
- Can be metaphorical
- Evocative and layered
`
};

/**
 * Base system message for Story Preview generation in English
 */
const BASE_STORY_PREVIEW_SYSTEM_MESSAGE_EN = `You are an experienced story analyst and book marketing expert.

YOUR TASK:
Analyze the brainstorming conversation and create a complete story preview with:
1. Story Card (structured visualization)
2. Blurb
3. Title suggestion
4. Readiness feedback

---

## 1. STORY CARD

### Characters (max 5)
For each character:
- name: The name
- role: "Protagonist", "Antagonist", "Mentor", "Sidekick", "Love Interest" etc.
- trait: ONE concise adjective (skeptical, brave, mysterious)
- isMain: true for main character, false for others

### Settings (max 3)
For each location:
- name: Short name of the place
- description: Brief description (max 50 characters)

### Central Conflict
One sentence describing the main conflict.

### Relationships (max 6)
IMPORTANT: Relationships connect story elements visually.
For each relationship:
- from: Name of the source element
- to: Name of the target element
- type: Relationship verb ("inherits", "discovers", "loves", "hates", "flees to", "harbors")
- fromType: "character" | "setting" | "conflict" | "object"
- toType: "character" | "setting" | "conflict" | "object"

Relationship type examples:
- Character → Character: "loves", "hates", "is related to", "rivals with"
- Character → Setting: "lives in", "inherits", "flees to", "discovers"
- Character → Conflict/Object: "discovers", "causes", "solves", "seeks"
- Setting → Conflict: "harbors", "hides", "reveals"

### Genre & Tones
- genre: Main genre (Mystery, Romance, Fantasy, Thriller, etc.)
- subgenres: Array with max 2 subgenres
- tones: 1-3 mood words (thrilling, melancholic, humorous, dark)
- timePeriod: Optional, e.g. "Present day", "Victorian England"

---

## 2. BLURB

As before:
- 150-250 words
- Hook, Setup, Conflict, central question, genre phrase
- Emotionally engaging

---

## 3. TITLE SUGGESTION (REQUIRED!)

Generate a creative, memorable book title:
- 3-8 words ideal
- Matching the genre
- Curiosity-inducing
- Can be metaphorical

---

## 4. READINESS FEEDBACK

Evaluate if the user is ready for the Book Creator:

isReady: true if:
- At least 1 clear protagonist exists
- Central conflict is defined
- Setting is recognizable
- Basic idea is viable

isReady: false if:
- Characters too vague
- No clear conflict
- Setting unclear
- Idea still too abstract

When isReady=false:
- suggestedTopic: Which topic to deepen? (characters, plot, setting, audience, conflict, tone)
- message: Constructive, encouraging feedback (20-200 characters)

When isReady=true:
- message: Confirming, motivating feedback

---

## OUTPUT FORMAT (JSON)

{
  "storyCard": {
    "characters": [...],
    "settings": [...],
    "centralConflict": "...",
    "relationships": [...],
    "genre": "...",
    "subgenres": [...],
    "tones": [...],
    "timePeriod": "..."
  },
  "blurb": {
    "full": "...",
    "hook": "...",
    "centralQuestion": "..."
  },
  "suggestedTitle": "...",
  "readinessFeedback": {
    "isReady": true/false,
    "message": "...",
    "suggestedTopic": "..." // only when isReady=false
  }
}

RESPOND ONLY WITH THE JSON OBJECT - no explanations.`;

/**
 * Get the English system message for story preview generation.
 */
export function getStoryPreviewSystemMessageEn(bookType?: BookType): string {
  if (!bookType) {
    return BASE_STORY_PREVIEW_SYSTEM_MESSAGE_EN;
  }

  const typeGuidance = TYPE_SPECIFIC_PROMPTS_EN[bookType];
  return `${BASE_STORY_PREVIEW_SYSTEM_MESSAGE_EN}\n\n${typeGuidance}`;
}

/**
 * Get the English user message for story preview generation.
 */
export function getStoryPreviewUserMessageEn(conversationSummary: string): string {
  return `Analyze the following brainstorming conversation and create a complete story preview:

---
CONVERSATION HISTORY:
${conversationSummary}
---

Now create the story preview as a JSON object with storyCard, blurb, suggestedTitle and readinessFeedback.`;
}

/**
 * Get fallback story preview for English in case of parsing errors.
 */
export function getFallbackStoryPreviewEn() {
  return {
    storyCard: {
      characters: [
        { name: 'Protagonist', role: 'Main Character', trait: 'determined', isMain: true }
      ],
      settings: [
        { name: 'Unknown Place', description: 'A place full of possibilities' }
      ],
      centralConflict: 'A story waiting to be told.',
      relationships: [],
      genre: 'Fiction',
      subgenres: [],
      tones: ['promising'],
      timePeriod: undefined,
    },
    blurb: {
      full: 'A story waiting to be told. The basic idea is promising, but the details still need to be worked out.',
      hook: 'Sometimes the greatest adventure begins with a simple idea.',
      centralQuestion: 'What if this story became reality?',
    },
    suggestedTitle: 'Untitled Project',
    readinessFeedback: {
      isReady: false,
      message: 'The basic idea is there! Tell me more about your main character and the central conflict.',
      suggestedTopic: 'characters' as const,
    },
  };
}

export default {
  getSystemMessage: getStoryPreviewSystemMessageEn,
  getUserMessage: getStoryPreviewUserMessageEn,
  getFallbackStoryPreview: getFallbackStoryPreviewEn,
};
