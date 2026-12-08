/**
 * Style Reference Image Definitions
 *
 * Predefined style reference images that users can select in Export Studio
 * to guide TTI generation toward a consistent visual style.
 *
 * Images are stored in the public Supabase bucket 'illustration-style-references'.
 */

export interface StyleReference {
  /** Unique identifier (e.g. 'watercolor-nature') */
  id: string;
  /** i18n key for the style name */
  nameKey: string;
  /** English description for display */
  description: string;
  /** Filename in the public bucket (e.g. 'watercolor-nature.png') */
  filename: string;
  /**
   * If true, this style appears in the curated 4-style picker shown by
   * the One-Click "Illustriertes Buch (Lite)" flow. Marketers / designers
   * can rotate the curated set without code changes elsewhere.
   *
   * Exactly four entries should carry this flag.
   */
  liteFeatured?: boolean;
}

/** Helper: returns only the styles flagged for the Lite picker. */
export function getLiteFeaturedStyleReferences(): StyleReference[] {
  return STYLE_REFERENCES.filter((ref) => ref.liteFeatured === true);
}

export type StyleReferenceGroupId =
  | 'traditional'
  | 'storybook'
  | 'professional'
  | 'modern'
  | 'atmospheric'
  | 'distinctive';

export interface StyleReferenceGroup {
  id: StyleReferenceGroupId;
  nameKey: string;
  styleIds: string[];
}

/**
 * All available style reference images (35 total).
 * Covers a broad spectrum of illustration styles from traditional to digital,
 * with strong coverage of children's book styles for ages 3-14.
 */
export const STYLE_REFERENCES: StyleReference[] = [
  // --- Traditional / Hand-drawn ---
  {
    id: 'watercolor-nature',
    nameKey: 'export.styleRef.watercolorNature',
    description: 'Soft watercolor forest/nature scene with flowing washes',
    filename: 'watercolor-nature.png',
  },
  {
    id: 'pencil-sketch',
    nameKey: 'export.styleRef.pencilSketch',
    description: 'Detailed pencil drawing with fine hatching',
    filename: 'pencil-sketch.png',
  },
  {
    id: 'ink-wash',
    nameKey: 'export.styleRef.inkWash',
    description: 'East-Asian inspired ink wash painting with bold strokes',
    filename: 'ink-wash.png',
  },
  {
    id: 'oil-painting',
    nameKey: 'export.styleRef.oilPainting',
    description: 'Rich oil painting with visible brush strokes and warm tones',
    filename: 'oil-painting.png',
  },

  // --- Children's Book / Storybook ---
  {
    id: 'storybook-classic',
    nameKey: 'export.styleRef.storybookClassic',
    description: 'Classic children\'s book illustration, warm and inviting',
    filename: 'storybook-classic.png',
  },
  {
    id: 'cartoon-bright',
    nameKey: 'export.styleRef.cartoonBright',
    description: 'Bright cartoon with bold outlines and vivid colors',
    filename: 'cartoon-bright.png',
    liteFeatured: true,
  },
  {
    id: 'paper-collage',
    nameKey: 'export.styleRef.paperCollage',
    description: 'Cut-paper collage style with layered textures',
    filename: 'paper-collage.png',
  },
  {
    id: 'whimsical-folk',
    nameKey: 'export.styleRef.whimsicalFolk',
    description: 'Folk art inspired with decorative patterns and earthy colors',
    filename: 'whimsical-folk.png',
    liteFeatured: true,
  },

  // --- Children's Book / Professional (Ages 4-14) ---
  {
    id: 'cozy-watercolor',
    nameKey: 'export.styleRef.cozyWatercolor',
    description: 'Cozy watercolor with soft outlines, warm tones, hand-painted feel',
    filename: 'cozy-watercolor.png',
    liteFeatured: true,
  },
  {
    id: 'chibi-kawaii',
    nameKey: 'export.styleRef.chibiKawaii',
    description: 'Round chibi characters with big eyes, cute proportions, kawaii style',
    filename: 'chibi-kawaii.png',
  },
  {
    id: 'polished-cartoon',
    nameKey: 'export.styleRef.polishedCartoon',
    description: 'Professional children\'s book cartoon, clean outlines, warm gradients',
    filename: 'polished-cartoon.png',
  },
  {
    id: 'fantasy-glow',
    nameKey: 'export.styleRef.fantasyGlow',
    description: 'Magical fantasy with glowing effects, polished, enchanted atmosphere',
    filename: 'fantasy-glow.png',
  },
  {
    id: 'comic-halftone',
    nameKey: 'export.styleRef.comicHalftone',
    description: 'Comic style with halftone dots, bold outlines, retro print feel',
    filename: 'comic-halftone.png',
  },
  {
    id: 'graphic-novel',
    nameKey: 'export.styleRef.graphicNovel',
    description: 'Detailed graphic novel art, mature proportions, atmospheric shading',
    filename: 'graphic-novel.png',
  },
  {
    id: 'cinematic-ya',
    nameKey: 'export.styleRef.cinematicYA',
    description: 'Semi-realistic cinematic illustration, dramatic lighting, young adult',
    filename: 'cinematic-ya.png',
  },
  {
    id: 'sci-fi-digital',
    nameKey: 'export.styleRef.sciFiDigital',
    description: 'Futuristic sci-fi with neon accents, holographic elements, tech style',
    filename: 'sci-fi-digital.png',
  },

  // --- Modern / Digital ---
  {
    id: 'digital-vibrant',
    nameKey: 'export.styleRef.digitalVibrant',
    description: 'Vibrant digital art with rich colors and clean lines',
    filename: 'digital-vibrant.png',
  },
  {
    id: 'anime-soft',
    nameKey: 'export.styleRef.animeSoft',
    description: 'Soft anime style with gentle colors and expressive eyes',
    filename: 'anime-soft.png',
  },
  {
    id: 'pixel-art',
    nameKey: 'export.styleRef.pixelArt',
    description: 'Retro pixel art with limited palette and chunky pixels',
    filename: 'pixel-art.png',
  },
  {
    id: 'flat-vector',
    nameKey: 'export.styleRef.flatVector',
    description: 'Clean flat vector illustration with geometric shapes',
    filename: 'flat-vector.png',
  },

  // --- Atmospheric / Mood ---
  {
    id: 'pastel-dreamy',
    nameKey: 'export.styleRef.pastelDreamy',
    description: 'Dreamy pastel illustration with soft gradients',
    filename: 'pastel-dreamy.png',
  },
  {
    id: 'gothic-dark',
    nameKey: 'export.styleRef.gothicDark',
    description: 'Dark gothic illustration with moody shadows and contrast',
    filename: 'gothic-dark.png',
  },
  {
    id: 'realistic-detailed',
    nameKey: 'export.styleRef.realisticDetailed',
    description: 'Realistic, highly detailed photographic illustration',
    filename: 'realistic-detailed.png',
  },
  {
    id: 'miniature-diorama',
    nameKey: 'export.styleRef.miniatureDiorama',
    description: 'Tilt-shift miniature diorama with tiny detailed scenes',
    filename: 'miniature-diorama.png',
  },

  // --- Children's Book / Distinctive Styles ---
  {
    id: 'handpainted-animation',
    nameKey: 'export.styleRef.handpaintedAnimation',
    description: 'Classic 2D hand-drawn feature animation with flowing outlines and rich gouache colors',
    filename: 'handpainted-animation.png',
  },
  {
    id: 'pixar-3d',
    nameKey: 'export.styleRef.pixar3d',
    description: 'Stylised 3D animated-feature CGI rendering with smooth lighting and vibrant appealing shapes',
    filename: 'pixar-3d.png',
    liteFeatured: true,
  },
  {
    id: 'ghibli-dreamy',
    nameKey: 'export.styleRef.ghibliDreamy',
    description: 'Dreamy hand-painted anime feature style with watercolor backgrounds and natural detail',
    filename: 'ghibli-dreamy.png',
  },
  {
    id: 'crayon-kids',
    nameKey: 'export.styleRef.crayonKids',
    description: 'Authentic children\'s crayon drawing style with waxy textures and charming imperfections',
    filename: 'crayon-kids.png',
  },
  {
    id: 'claymation-3d',
    nameKey: 'export.styleRef.claymation3d',
    description: 'Claymation stop-motion style with visible clay textures and handcrafted miniature look',
    filename: 'claymation-3d.png',
  },
  {
    id: 'retro-vintage',
    nameKey: 'export.styleRef.retroVintage',
    description: 'Mid-century 1950s-60s illustration with limited retro palette and geometric shapes',
    filename: 'retro-vintage.png',
  },
  {
    id: 'enchanted-cgi',
    nameKey: 'export.styleRef.enchantedCgi',
    description: 'Modern polished 3D CGI feature animation with magical effects and cinematic lighting',
    filename: 'enchanted-cgi.png',
  },
  {
    id: 'heroic-comic',
    nameKey: 'export.styleRef.heroicComic',
    description: 'Classic 1960s-70s superhero comic book style with bold ink, Ben-Day dots, silver age aesthetic',
    filename: 'heroic-comic.png',
  },
  {
    id: 'brushy-storybook',
    nameKey: 'export.styleRef.brushyStorybook',
    description: 'Sketchy illustrated storybook with visible brush outlines, textured strokes, earthy muted palette',
    filename: 'brushy-storybook.png',
  },
  {
    id: 'polished-textured-cartoon',
    nameKey: 'export.styleRef.polishedTexturedCartoon',
    description: 'Polished cartoon with clean outlines, filled colors, visible brush texture, animated TV concept art quality',
    filename: 'polished-textured-cartoon.png',
  },
  {
    id: 'cinematic-storybook',
    nameKey: 'export.styleRef.cinematicStorybook',
    description: 'Cinematic digital painting with big expressive eyes, warm god-ray lighting, detailed fur textures',
    filename: 'cinematic-storybook.png',
  },
];

/**
 * Style reference groups for accordion display in the selection modal.
 */
export const STYLE_REFERENCE_GROUPS: StyleReferenceGroup[] = [
  {
    id: 'traditional',
    nameKey: 'export.styleRefGroup.traditional',
    styleIds: ['watercolor-nature', 'pencil-sketch', 'ink-wash', 'oil-painting'],
  },
  {
    id: 'storybook',
    nameKey: 'export.styleRefGroup.storybook',
    styleIds: ['storybook-classic', 'cartoon-bright', 'paper-collage', 'whimsical-folk'],
  },
  {
    id: 'professional',
    nameKey: 'export.styleRefGroup.professional',
    styleIds: [
      'cozy-watercolor', 'chibi-kawaii', 'polished-cartoon', 'fantasy-glow',
      'comic-halftone', 'graphic-novel', 'cinematic-ya', 'sci-fi-digital',
    ],
  },
  {
    id: 'modern',
    nameKey: 'export.styleRefGroup.modern',
    styleIds: ['digital-vibrant', 'anime-soft', 'pixel-art', 'flat-vector'],
  },
  {
    id: 'atmospheric',
    nameKey: 'export.styleRefGroup.atmospheric',
    styleIds: ['pastel-dreamy', 'gothic-dark', 'realistic-detailed', 'miniature-diorama'],
  },
  {
    id: 'distinctive',
    nameKey: 'export.styleRefGroup.distinctive',
    styleIds: [
      'handpainted-animation', 'pixar-3d', 'ghibli-dreamy', 'crayon-kids',
      'claymation-3d', 'retro-vintage', 'enchanted-cgi', 'heroic-comic',
      'brushy-storybook', 'polished-textured-cartoon', 'cinematic-storybook',
    ],
  },
];

/**
 * Find a style reference by ID.
 */
export function getStyleReferenceById(id: string): StyleReference | undefined {
  return STYLE_REFERENCES.find((ref) => ref.id === id);
}

/**
 * Build a public URL for a style reference image.
 * The `illustration-style-references` bucket is public — no client / signed URL needed,
 * Supabase's public object URL format is stable.
 */
export function getStyleReferencePublicUrl(filename: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set');
  }
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/illustration-style-references/${filename}`;
}
