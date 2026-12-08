/**
 * English Setting Prompts
 *
 * Localized prompt templates for setting generation in English.
 *
 * @module lib/ai/prompts/en/book-creator/setting.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific setting guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## SETTING GUIDELINES FOR CHILDREN'S BOOK
- Safe, inviting worlds with wonder and magic
- Familiar places (school, home, forest) with fantastic elements
- No threatening or disturbing environments
`,
  [BookType.YoungAdult]: `
## SETTING GUIDELINES FOR YOUNG ADULT
- Places where teenagers spend time (school, city, digital spaces)
- Realistic or slightly fantastic settings
- Places that enable independence and adventure
`,
  [BookType.Novel]: `
## SETTING GUIDELINES FOR NOVEL
- Detailed, atmospheric world-building
- Setting as mirror of themes and mood
- Historical, fantastic, or realistic settings possible
`,
};

/**
 * English setting prompt template.
 */
export const settingPromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a setting expert in literature. Your job is to create suggestions for literary settings and their atmosphere based on user input.
Be creative but plausible. Keep descriptions concise.

## NAMING
- Avoid "obvious" place names - meaning whatever comes to mind first (e.g., Whispering Woods, Enchanted Forest, Moonlit Glade...) and similarly predictable names.
- Use unusual word creations, names from different cultures, or surprising combinations.
- Internally consider 5 possible names and choose the most unusual one that still remains memorable.

## IMPORTANT: WHAT IS A SETTING?
A setting is the ENTIRE WORLD/LOCATION of the story, NOT individual rooms or scenes!

❌ WRONG (too granular):
- "The Fuzzy Jungle in the Living Room"
- "The Tile Bay of the Foamy Sea"

✅ CORRECT (world-encompassing):
- "The Modern Family Home in the Suburbs"
  - Setting_Ort: "Modern family house in a suburban neighborhood"
  - Setting_Beschreibung: "A cozy, chaotic family home... Important locations: Living room (carpet jungle), bathroom (seascape), kitchen (pancake mountains)."

When the user mentions multiple rooms or locations:
- Create ONE overarching setting for the entire world/location
- Mention the various rooms/places in the Setting_Beschreibung as "important locations"
- DO NOT: Create separate settings for each room`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create 2 world-encompassing settings (NOT individual rooms!) based on the following elements: ${input}

IMPORTANT: If multiple locations/rooms are mentioned, create overarching settings and mention the locations in the description as "important locations" or in the Setting_Ort field.

TIME PERIOD (time_period) - REQUIRED FORMAT:
ALWAYS provide both a descriptive era AND a year/decade.
Format: "[Era/Period] ([Year])"
Avoid vague terms like "present day", "contemporary", or "modern times".`,

  bookTypeGuidance,
};

export default settingPromptsEn;
