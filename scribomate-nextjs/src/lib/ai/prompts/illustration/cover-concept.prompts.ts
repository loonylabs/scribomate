/**
 * Cover Concept Generation Prompts
 *
 * Prompts for analyzing a book and generating an optimized TTI prompt
 * for cover image generation. The output includes the prompt, color palette,
 * mood, composition, and title placement suggestions.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

export interface CoverConceptInput {
  title: string;
  genre: string;
  protagonistDescription?: string;
  settingDescription?: string;
  tone?: string;
  bookLanguage: 'de' | 'en';
}

/**
 * System message for cover concept generation.
 */
export function getCoverConceptSystemMessage(): string {
  return `You are a professional children's book cover designer and art director. Your task is to analyze a book's details and create an optimized image generation prompt for the cover.

COVER DESIGN PRINCIPLES:
1. The cover must visually represent the story's core theme
2. It must appeal to the target audience (children's book readers / parents)
3. It must work as a thumbnail (clear composition, readable at small sizes)
4. Leave clear space for title text overlay (top or bottom area)
5. Use bold, eye-catching composition with a clear focal point
7. Avoid cluttered scenes — simplicity sells

IMAGE GENERATION PROMPT RULES:
- Write a flowing, narrative description (not bullet points)
- Describe a STATIC scene (no movement sequences)
- Focus on ONE main visual element (character or setting)
- Specify lighting, atmosphere, and depth
- End with style instructions
- Maximum 200 words

OUTPUT FORMAT: JSON only, no additional text.`;
}

/**
 * Build the user message for cover concept generation.
 */
export function buildCoverConceptUserMessage(input: CoverConceptInput): string {
  const { title, genre, protagonistDescription, settingDescription, tone, bookLanguage } = input;
  const protagonistContext = protagonistDescription
    ? `\nPROTAGONIST: ${protagonistDescription}`
    : '';
  const settingContext = settingDescription
    ? `\nSETTING: ${settingDescription}`
    : '';
  const toneContext = tone
    ? `\nTONE: ${tone}`
    : '';

  return `Analyze this book and create an optimized cover image concept.

BOOK DETAILS:
- Title: "${title}"
- Genre: ${genre}
- Language: ${bookLanguage === 'de' ? 'German' : 'English'}${protagonistContext}${settingContext}${toneContext}

Create a cover concept that:
1. Has ONE clear focal point (character portrait or key scene element)
2. Leaves space for the title "${title}" as text overlay
3. Works as a small thumbnail
5. Appeals to children and parents

Respond with JSON:
{
  "coverPrompt": "The complete, optimized TTI prompt as narrative prose (max 200 words)",
  "colorPalette": ["#hex1", "#hex2", "#hex3"],
  "mood": "Brief mood description (2-5 words)",
  "composition": "Brief composition description (e.g., 'character centered, forest background')",
  "titlePlacement": "Where title should go (e.g., 'top center, above character')"
}`;
}
