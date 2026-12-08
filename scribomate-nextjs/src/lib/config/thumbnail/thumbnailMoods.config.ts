/**
 * Thumbnail Mood Configuration
 *
 * Defines mood/tone options for thumbnail generation.
 * Each mood provides guidance for TTI image generation, title suggestions,
 * and subtitle suggestions — ensuring consistent tone across all outputs.
 *
 * Smart defaults are mapped by target age group so children's books
 * automatically get age-appropriate moods (overridable by user).
 */

import type { TargetAgeGroup } from '@/shared/config/target-age-group.config';

export type ThumbnailMoodId =
  | 'cheerful'
  | 'adventurous'
  | 'cozy'
  | 'exciting'
  | 'magical'
  | 'dramatic'
  | 'mysterious'
  | 'funny';

export interface ThumbnailMood {
  id: ThumbnailMoodId;
  labelDe: string;
  labelEn: string;
  /** Visual guidance injected into the TTI prompt system/user message */
  ttiGuidance: string;
  /** Tone guidance injected into title suggestion system message */
  titleGuidance: string;
  /** Tone guidance injected into subtitle suggestion system message */
  subtitleGuidance: string;
}

export const THUMBNAIL_MOODS: ThumbnailMood[] = [
  {
    id: 'cheerful',
    labelDe: 'Fröhlich',
    labelEn: 'Cheerful',
    ttiGuidance:
      'Bright, warm color palette with sunshine yellows, soft greens, and sky blues. ' +
      'Happy, smiling character expressions. Soft, warm lighting (golden hour or daylight). ' +
      'Friendly, inviting composition. Do NOT use dark, scary, threatening, or gloomy elements.',
    titleGuidance:
      'Use positive, uplifting, and fun language. Avoid scary, dark, threatening, or dramatic words. ' +
      'Prefer cheerful exclamations, playful phrasing, and warmth.',
    subtitleGuidance:
      'Keep the tone light, warm, and encouraging. Avoid dramatic tension or fear-based hooks. ' +
      'Use friendly, inviting language.',
  },
  {
    id: 'adventurous',
    labelDe: 'Abenteuerlich',
    labelEn: 'Adventurous',
    ttiGuidance:
      'Bold, vibrant colors with a sense of wonder and discovery. ' +
      'Characters show curiosity, excitement, or determination (not fear). ' +
      'Dynamic composition suggesting movement or journey. Bright, saturated lighting. ' +
      'Background hints at exploration (paths, landscapes, open spaces). Avoid dark or threatening imagery.',
    titleGuidance:
      'Use action-oriented, exciting language that conveys exploration and discovery. ' +
      'Focus on wonder and bravery, not danger or fear. Prefer words like "adventure", "discover", "journey".',
    subtitleGuidance:
      'Complement with a sense of discovery or quest. Avoid fear-based hooks. ' +
      'Use curious, forward-looking language.',
  },
  {
    id: 'cozy',
    labelDe: 'Gemütlich',
    labelEn: 'Cozy',
    ttiGuidance:
      'Warm, muted earth tones and soft pastels. Gentle, diffused lighting (firelight, lamplight, twilight). ' +
      'Characters in comfortable, safe settings (indoors, nests, blankets). ' +
      'Soft textures and rounded shapes. Calm, peaceful expressions. Storybook illustration style.',
    titleGuidance:
      'Use warm, comforting language. Evoke safety, home, and togetherness. ' +
      'Avoid urgency, action, or dramatic words. Prefer soft, gentle phrasing.',
    subtitleGuidance:
      'Keep the tone soothing and inviting. Use words that evoke comfort, warmth, and belonging.',
  },
  {
    id: 'exciting',
    labelDe: 'Spannend',
    labelEn: 'Exciting',
    ttiGuidance:
      'Vivid, high-energy colors with dynamic composition. Strong diagonal lines and sense of motion. ' +
      'Characters show determination, surprise, or thrill (positive tension, not horror). ' +
      'Dramatic but bright lighting — spotlight effects, lens flares. High contrast without being dark.',
    titleGuidance:
      'Use energetic, suspenseful language that creates anticipation. ' +
      'Focus on positive tension and curiosity, not fear. Cliffhanger-style hooks welcome.',
    subtitleGuidance:
      'Build on the excitement with a teaser or question. Keep it energetic and forward-moving.',
  },
  {
    id: 'magical',
    labelDe: 'Magisch',
    labelEn: 'Magical',
    ttiGuidance:
      'Enchanted color palette with purples, teals, and gold accents. Glowing elements, sparkles, and light particles. ' +
      'Ethereal, fantasy-style lighting with soft bloom effects. ' +
      'Characters show wonder and awe. Dreamlike, fantastical setting. Storybook or painterly style.',
    titleGuidance:
      'Use enchanting, wonder-filled language. Evoke magic, transformation, and possibility. ' +
      'Prefer mystical and whimsical words over dark or threatening ones.',
    subtitleGuidance:
      'Complement with a sense of enchantment or wonder. Use dreamy, imaginative language.',
  },
  {
    id: 'dramatic',
    labelDe: 'Dramatisch',
    labelEn: 'Dramatic',
    ttiGuidance:
      'Cinematic lighting with strong contrast and deep shadows. Dramatic camera angles. ' +
      'Intense, focused character expressions. Bold, saturated color palette. ' +
      'High visual impact suitable for attention-grabbing thumbnails.',
    titleGuidance:
      'Use impactful, emotionally charged language. Dramatic hooks, strong statements, and urgency are welcome. ' +
      'Focus on emotional stakes and tension.',
    subtitleGuidance:
      'Amplify the dramatic tone with a complementary hook or tagline. Strong emotional language.',
  },
  {
    id: 'mysterious',
    labelDe: 'Geheimnisvoll',
    labelEn: 'Mysterious',
    ttiGuidance:
      'Moody color palette with deep blues, purples, and silver. Atmospheric lighting with fog, mist, or moonlight. ' +
      'Partially hidden elements that spark curiosity. Characters show intrigue or concentration. ' +
      'Subtle, layered composition with depth.',
    titleGuidance:
      'Use intriguing, question-provoking language. Evoke secrets, puzzles, and hidden things. ' +
      'Avoid outright scary language — focus on curiosity, not fear.',
    subtitleGuidance:
      'Complement with a teasing hint or question. Spark curiosity without revealing too much.',
  },
  {
    id: 'funny',
    labelDe: 'Lustig',
    labelEn: 'Funny',
    ttiGuidance:
      'Bright, bold, cartoon-like colors. Exaggerated silly expressions and poses. ' +
      'Playful, slightly chaotic composition. Comic-style or caricature aesthetic. ' +
      'Unexpected visual gags or absurd elements. Lighthearted and energetic.',
    titleGuidance:
      'Use humorous, playful, and slightly cheeky language. Puns and wordplay welcome. ' +
      'Keep it light and fun — avoid anything serious or dark.',
    subtitleGuidance:
      'Add a punchline, quip, or funny twist. Keep the humor age-appropriate and lighthearted.',
  },
];

/**
 * Smart default mood based on target age group.
 * Returns undefined if no age group is set (user must choose).
 */
export function getDefaultMoodForAgeGroup(ageGroup?: string): ThumbnailMoodId | undefined {
  if (!ageGroup) return undefined;

  switch (ageGroup) {
    case '2-3':
    case '4-6':
      return 'cheerful';
    case '7-8':
    case '9-11':
      return 'adventurous';
    case '12-13':
      return 'exciting';
    default:
      return undefined;
  }
}

/**
 * Get a mood by ID. Returns undefined if not found.
 */
export function getThumbnailMood(id: ThumbnailMoodId): ThumbnailMood | undefined {
  return THUMBNAIL_MOODS.find((m) => m.id === id);
}

/** All valid mood IDs */
export const VALID_THUMBNAIL_MOOD_IDS: ThumbnailMoodId[] = THUMBNAIL_MOODS.map((m) => m.id);
