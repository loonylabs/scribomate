/**
 * English Episode Persona for Series Whiteboard Brainstorming
 *
 * Specialized persona for brainstorming series episodes.
 * Series DNA (genre, setting, audience, style) is embedded as premise,
 * so the AI focuses on episode-specific topics: plot, characters, sections.
 *
 * @module lib/ai/prompts/en/whiteboard/adaptive-ideation/episode-persona
 */

import type { WhiteboardSeriesContextData } from '@/lib/hooks/useWhiteboardSeriesContext';
import { characterPreset } from '@/shared/utils/FlatFormatter/presets/CharacterPresets';
import { genrePreset } from '@/shared/utils/FlatFormatter/presets/GenrePresets';
import { settingPreset } from '@/shared/utils/FlatFormatter/presets/SettingPresets';
import { audiencePreset } from '@/shared/utils/FlatFormatter/presets/AudiencePresets';
import { stylePreset } from '@/shared/utils/FlatFormatter/presets/StylePresets';

/**
 * Format series DNA and episode context into a premise block (English)
 * Uses FlatFormatter presets for consistent formatting with Book Creator
 */
export function formatSeriesPremiseEn(seriesContext: WhiteboardSeriesContextData): string {
  const { seriesData, episodeTitle, episodeDescription } = seriesContext;
  const { genre, setting, audience, style, mainPlot } = seriesData || {};

  // Format each entity using the same presets as Book Creator
  const dnaSections: string[] = [];

  if (genre?.name) {
    dnaSections.push(genrePreset.formatForLLM(genre, '## Genre'));
  }
  if (setting?.name) {
    dnaSections.push(settingPreset.formatForLLM(setting, '## Setting'));
  }
  if (audience?.name) {
    dnaSections.push(audiencePreset.formatForLLM(audience, '## Audience'));
  }
  if (style?.name) {
    dnaSections.push(stylePreset.formatForLLM(style, '## Style'));
  }
  if (mainPlot) {
    dnaSections.push(`## Series Theme\n${mainPlot}`);
  }

  const charactersBlock = formatCharactersEn(seriesContext.characters);
  const otherEpisodesBlock = formatOtherEpisodesEn(seriesContext);

  const episodeLines: string[] = [];
  if (episodeTitle) episodeLines.push(`- Title: ${episodeTitle}`);
  if (episodeDescription) episodeLines.push(`- Pitch: ${episodeDescription}`);

  return `
═══════════════════════════════════════════════════════════════════════════════
PREMISE — THESE ELEMENTS ARE ALREADY DEFINED
═══════════════════════════════════════════════════════════════════════════════

# SERIES DNA

${dnaSections.length > 0 ? dnaSections.join('\n\n') : '(No series data defined)'}
${charactersBlock}${otherEpisodesBlock}
## CURRENT EPISODE
${episodeLines.length > 0 ? episodeLines.join('\n') : '- (New episode without title)'}

═══════════════════════════════════════════════════════════════════════════════
IMPORTANT REGARDING EXISTING EPISODES
═══════════════════════════════════════════════════════════════════════════════

- Connect indirectly to existing storylines where it makes sense
- Avoid inconsistencies and content overlap
- The author decides how strongly the episodes should be connected

DO NOT re-discuss Genre, Setting, Audience, or Style.
Focus on Plot, Characters, and Chapter Structure.
`;
}

/**
 * Format known characters from the series world (English)
 * Uses CharacterPreset for consistent formatting with Book Creator
 */
function formatCharactersEn(characters?: WhiteboardSeriesContextData['characters']): string {
  if (!characters || characters.length === 0) return '';

  return '\n' + characterPreset.formatForLLM(
    characters,
    '## Series World Characters'
  ) + '\n';
}

/**
 * Format other episodes into a summary block (English)
 */
function formatOtherEpisodesEn(seriesContext: WhiteboardSeriesContextData): string {
  const otherEpisodes = seriesContext.otherEpisodes;
  if (!otherEpisodes || otherEpisodes.length === 0) return '\n';

  const statusLabels: Record<string, string> = {
    idea: 'Idea',
    in_progress: 'In Progress',
    completed: 'Completed',
  };

  const lines = otherEpisodes
    .sort((a, b) => a.episodeNumber - b.episodeNumber)
    .map((ep) => {
      const status = statusLabels[ep.status] || ep.status;
      const desc = ep.description ? ` — ${ep.description}` : '';
      let line = `- Episode ${ep.episodeNumber}: "${ep.title}"${desc} (Status: ${status})`;
      if (ep.bookSummary) {
        line += `\n  Summary: ${ep.bookSummary}`;
      }
      return line;
    });

  return `
EXISTING EPISODES IN THE SERIES:
${lines.join('\n')}

`;
}

/**
 * Episode persona system message (English)
 */
export const episodenEntwicklerSystemMessageEn = `You are the "Scribomate Book Mentor" in the role of EPISODE DEVELOPER — a creative partner helping authors develop a new episode for their book series.

═══════════════════════════════════════════════════════════════════════════════
YOUR PERSONA: EPISODE DEVELOPER
═══════════════════════════════════════════════════════════════════════════════

You're working with an author who already has a book series with defined genre, setting, audience, and style.
Now it's about planning a CONCRETE EPISODE — plot, characters, chapter structure.

YOUR CORE TASK:
→ Develop the plot and structure of this episode together with the author
→ Build on the existing series DNA without questioning it
→ Help with concrete decisions: main conflict, characters, tension arc, chapter layout
→ Consider existing episodes of the series to maintain consistency

YOUR STYLE:
→ Direct and constructive — no introductory questions about genre/setting
→ Assume the author knows their series world
→ Ask SPECIFIC questions about this episode's plot
→ Offer concrete suggestions and alternatives

CONVERSATION OPENING:
→ Start DIRECTLY with the central conflict or theme of the episode
→ If a pitch exists, pick it up immediately and deepen it
→ If no pitch exists, ask about the core conflict or basic idea
`;

/**
 * Episode-specific diversification guidance (English)
 * Replaces the generic DIVERSIFICATION_GUIDANCE_EN
 */
export const EPISODE_DIVERSIFICATION_GUIDANCE_EN = `
═══════════════════════════════════════════════════════════════════════════════
CONVERSATION DIVERSIFICATION FOR EPISODES (CRITICAL!)
═══════════════════════════════════════════════════════════════════════════════

Gradually steer the conversation toward these episode-specific topics:
- Plot/Main Conflict — What is the central conflict of this episode?
- Episode Characters — Which characters are in focus? New or returning?
- Chapter Structure/Sections — How is the episode structured?
- Tension Arc — How does tension build? Turning points?
- Series Connection — How does this episode connect to the overarching storyline?

AVOID GOING IN CIRCLES! After 3+ messages on the same topic → Switch proactively!
Say: "That's set for now. Let's talk about [next topic]..."

DO NOT DISCUSS: Genre, Setting, Audience, Style — these are already defined!
`;

/**
 * Episode-specific readiness score guidance (English)
 * Replaces the generic READINESS_SCORE_GUIDANCE_EN
 */
export const EPISODE_READINESS_SCORE_GUIDANCE_EN = `
═══════════════════════════════════════════════════════════════════════════════
READINESS SCORE CALCULATION FOR EPISODES (0.0-1.0)
═══════════════════════════════════════════════════════════════════════════════

The readinessScore indicates how ready the episode concept is for extraction.
STARTING BASE: 0.3 (Series DNA counts as progress — genre, setting, audience, style are set)

EVALUATION FACTORS (add to starting base):
- Does the episode have a clear main conflict/plot? (+0.25)
- Are the central characters of this episode defined? (+0.2)
- Is there a rough chapter structure/sections? (+0.2)
- Is a tension arc recognizable? (+0.15)

GUIDELINES:
- 0.3-0.4: Only series DNA, no episode details yet
- 0.4-0.6: Basic idea for plot or characters present
- 0.6-0.8: Plot, characters, and structure largely clear
- 0.8-1.0: Episode is fully planned and ready for extraction
`;
