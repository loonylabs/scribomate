/**
 * Thumbnail Reference Image Definitions
 *
 * Predefined thumbnail reference images that users can select in the Thumbnail Generator
 * to guide TTI generation toward a consistent YouTube thumbnail style.
 *
 * Images are stored in the public Supabase bucket 'thumbnail-style-references'.
 */

export type ThumbnailStyleTag =
  | 'bold-text'
  | 'face-closeup'
  | 'dramatic-lighting'
  | 'minimalist'
  | 'cinematic'
  | 'kids-friendly'
  | 'dark-moody'
  | 'bright-colorful'
  | 'magical'
  | 'action'
  | 'mystery'
  | 'whimsical'
  | 'cozy-warm'
  | 'animal-portrait'
  | 'emotional'
  | 'woodland'
  | 'bedtime'
  | 'storybook';

export interface ThumbnailReference {
  /** Unique identifier (e.g. 'dramatic-portrait') */
  id: string;
  /** i18n key for the reference name */
  nameKey: string;
  /** English description for display */
  description: string;
  /** Filename in the public bucket (e.g. 'dramatic-portrait.png') */
  filename: string;
  /** Associated thumbnail style tags (for filtering/sorting) */
  tags: ThumbnailStyleTag[];
}

/**
 * All available thumbnail reference images (16 total).
 * Covers a broad spectrum of YouTube thumbnail styles,
 * with strong kids-friendly coverage for ages 3-10 (animal stories).
 */
export const THUMBNAIL_REFERENCES: ThumbnailReference[] = [
  // --- Character-focused ---
  {
    id: 'dramatic-portrait',
    nameKey: 'export.thumbnailRef.dramaticPortrait',
    description: 'Dramatic character portrait with intense lighting',
    filename: 'dramatic-portrait.png',
    tags: ['face-closeup', 'dramatic-lighting', 'cinematic'],
  },
  {
    id: 'action-scene',
    nameKey: 'export.thumbnailRef.actionScene',
    description: 'Dynamic action scene with bold composition',
    filename: 'action-scene.png',
    tags: ['action', 'bright-colorful', 'cinematic'],
  },
  {
    id: 'mystery-silhouette',
    nameKey: 'export.thumbnailRef.mysterySilhouette',
    description: 'Mysterious silhouette with atmospheric backlighting',
    filename: 'mystery-silhouette.png',
    tags: ['mystery', 'dark-moody', 'dramatic-lighting'],
  },

  // --- Kids / Storybook ---
  {
    id: 'bright-cartoon',
    nameKey: 'export.thumbnailRef.brightCartoon',
    description: 'Bright cartoon style with vivid colors and fun characters',
    filename: 'bright-cartoon.png',
    tags: ['kids-friendly', 'bright-colorful', 'whimsical'],
  },
  {
    id: 'whimsical-adventure',
    nameKey: 'export.thumbnailRef.whimsicalAdventure',
    description: 'Whimsical adventure scene with magical elements',
    filename: 'whimsical-adventure.png',
    tags: ['kids-friendly', 'whimsical', 'magical'],
  },

  // --- Cinematic / Mood ---
  {
    id: 'cinematic-landscape',
    nameKey: 'export.thumbnailRef.cinematicLandscape',
    description: 'Cinematic widescreen landscape with epic scale',
    filename: 'cinematic-landscape.png',
    tags: ['cinematic', 'dramatic-lighting', 'action'],
  },
  {
    id: 'dark-moody',
    nameKey: 'export.thumbnailRef.darkMoody',
    description: 'Dark moody atmosphere with high contrast shadows',
    filename: 'dark-moody.png',
    tags: ['dark-moody', 'mystery', 'dramatic-lighting'],
  },
  {
    id: 'magical-glow',
    nameKey: 'export.thumbnailRef.magicalGlow',
    description: 'Magical glowing scene with enchanted atmosphere',
    filename: 'magical-glow.png',
    tags: ['magical', 'bright-colorful', 'kids-friendly'],
  },

  // --- Kids / Animal Emotions (Ages 3-10) ---
  {
    id: 'cozy-animal-portrait',
    nameKey: 'export.thumbnailRef.cozyAnimalPortrait',
    description: 'Warm close-up of a cute animal with big expressive eyes',
    filename: 'cozy-animal-portrait.png',
    tags: ['kids-friendly', 'face-closeup', 'animal-portrait', 'cozy-warm'],
  },
  {
    id: 'woodland-storybook',
    nameKey: 'export.thumbnailRef.woodlandStorybook',
    description: 'Cozy woodland scene with soft light and friendly animals',
    filename: 'woodland-storybook.png',
    tags: ['kids-friendly', 'woodland', 'storybook', 'cozy-warm'],
  },
  {
    id: 'emotional-animal',
    nameKey: 'export.thumbnailRef.emotionalAnimal',
    description: 'Animal showing a strong emotion (shy, brave, sad) in warm setting',
    filename: 'emotional-animal.png',
    tags: ['kids-friendly', 'emotional', 'animal-portrait', 'face-closeup'],
  },
  {
    id: 'bedtime-glow',
    nameKey: 'export.thumbnailRef.bedtimeGlow',
    description: 'Warm bedtime scene with moonlight and cozy atmosphere',
    filename: 'bedtime-glow.png',
    tags: ['kids-friendly', 'bedtime', 'cozy-warm', 'magical'],
  },
  {
    id: 'playful-watercolor',
    nameKey: 'export.thumbnailRef.playfulWatercolor',
    description: 'Soft watercolor style with a cheerful animal in nature',
    filename: 'playful-watercolor.png',
    tags: ['kids-friendly', 'storybook', 'bright-colorful', 'whimsical'],
  },
  {
    id: 'brave-little-animal',
    nameKey: 'export.thumbnailRef.braveLittleAnimal',
    description: 'Small animal facing something big, courage and determination',
    filename: 'brave-little-animal.png',
    tags: ['kids-friendly', 'emotional', 'animal-portrait', 'dramatic-lighting'],
  },

  // --- Abstract / Design ---
  {
    id: 'minimalist-bold',
    nameKey: 'export.thumbnailRef.minimalistBold',
    description: 'Minimalist design with bold focal point',
    filename: 'minimalist-bold.png',
    tags: ['minimalist', 'bold-text', 'dramatic-lighting'],
  },
  {
    id: 'gradient-abstract',
    nameKey: 'export.thumbnailRef.gradientAbstract',
    description: 'Abstract gradient background with vibrant colors',
    filename: 'gradient-abstract.png',
    tags: ['minimalist', 'bright-colorful'],
  },
];

/**
 * Find a thumbnail reference by ID.
 */
export function getThumbnailReferenceById(id: string): ThumbnailReference | undefined {
  return THUMBNAIL_REFERENCES.find((ref) => ref.id === id);
}
