/**
 * Thumbnail Presets Configuration
 *
 * Platform-aware presets for thumbnail generation.
 * Each preset defines aspect ratio, dimensions, and prompt style rules
 * tailored to a specific platform (YouTube, Instagram, Book Cover, etc.).
 */

export type ThumbnailPresetId =
  | 'youtube-thumbnail'
  | 'instagram-post'
  | 'instagram-story'
  | 'book-cover'
  | 'custom';

export interface ThumbnailPreset {
  id: ThumbnailPresetId;
  /** Display label (e.g., "YouTube Thumbnail") */
  label: string;
  /** Short platform context hint (e.g., "1280x720 - YouTube") */
  platformHint: string;
  /** Aspect ratio string for TTI */
  aspectRatio: '16:9' | '1:1' | '9:16' | '3:4';
  /** Target dimensions in pixels */
  dimensions: { width: number; height: number };
  /** Style rules injected into LLM system message */
  promptStyleRules: string[];
  /** Default text position hint for negative space reservation */
  defaultTextPosition: 'top' | 'bottom' | 'left' | 'right' | 'center' | 'none';
}

export const THUMBNAIL_PRESETS: ThumbnailPreset[] = [
  {
    id: 'youtube-thumbnail',
    label: 'YouTube Thumbnail',
    platformHint: '1280x720 - YouTube',
    aspectRatio: '16:9',
    dimensions: { width: 1280, height: 720 },
    promptStyleRules: [
      'Bold, eye-catching composition with high contrast and a single focal point',
      'Must work at 320x180 thumbnail preview size (readable at small scale)',
      'Face close-up with exaggerated emotional expression when characters are present',
      'Use cinematic lighting, dramatic angles, and vivid saturated colors',
      'Simple, uncluttered background that does not compete with the subject',
    ],
    defaultTextPosition: 'none',
  },
  {
    id: 'instagram-post',
    label: 'Instagram Post',
    platformHint: '1080x1080 - Instagram',
    aspectRatio: '1:1',
    dimensions: { width: 1080, height: 1080 },
    promptStyleRules: [
      'Aesthetic, moody composition with rich tonal depth',
      'Center-weighted subject with balanced negative space',
      'Soft, natural lighting or stylized color grading',
      'Detailed textures and layered visual elements',
      'Works as a standalone visual story in a square frame',
    ],
    defaultTextPosition: 'bottom',
  },
  {
    id: 'instagram-story',
    label: 'Instagram Story',
    platformHint: '1080x1920 - Instagram Story',
    aspectRatio: '9:16',
    dimensions: { width: 1080, height: 1920 },
    promptStyleRules: [
      'Vertical, immersive full-bleed composition',
      'Dramatic perspective — low angle or extreme close-up',
      'Strong visual hierarchy from top to bottom',
      'Bold colors and high contrast for mobile viewing',
      'Reserve clear space at top and bottom for text overlays',
    ],
    defaultTextPosition: 'top',
  },
  {
    id: 'book-cover',
    label: 'Book Cover',
    platformHint: '900x1200 - Book Cover',
    aspectRatio: '3:4',
    dimensions: { width: 900, height: 1200 },
    promptStyleRules: [
      'Atmospheric, narrative composition that hints at the story',
      'Reserve clear negative space in the upper third for title text',
      'Reserve a smaller area at the bottom for author name',
      'Use genre-appropriate mood lighting and color palette',
      'Painterly or illustrated style rather than photorealistic',
      'Single dominant visual element that anchors the cover',
    ],
    defaultTextPosition: 'top',
  },
  {
    id: 'custom',
    label: 'Custom',
    platformHint: 'Custom aspect ratio',
    aspectRatio: '16:9',
    dimensions: { width: 1280, height: 720 },
    promptStyleRules: [
      'Bold, eye-catching composition with high contrast',
      'Genre-appropriate mood and atmosphere',
      'Use cinematic lighting and dramatic angles',
      'Describe specific visual elements, not abstract concepts',
    ],
    defaultTextPosition: 'none',
  },
];

/**
 * Get a preset by ID. Returns the custom preset as fallback.
 */
export function getThumbnailPreset(id: ThumbnailPresetId): ThumbnailPreset {
  return THUMBNAIL_PRESETS.find((p) => p.id === id) || THUMBNAIL_PRESETS[THUMBNAIL_PRESETS.length - 1];
}

/**
 * Get the default preset (YouTube Thumbnail).
 */
export function getDefaultThumbnailPreset(): ThumbnailPreset {
  return THUMBNAIL_PRESETS[0];
}
