import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

/**
 * ============================================================================
 * Thumbnail Reference Image Generator for Scribomate
 * ============================================================================
 *
 * Generates 16 thumbnail reference images using TTI middleware.
 * Each image represents a distinct YouTube thumbnail style for users to select
 * as a visual guide for their book thumbnails.
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *   npx ts-node scripts/generate-thumbnail-references.ts
 *
 * ============================================================================
 * OUTPUT
 * ============================================================================
 *
 *   ./output/thumbnail-references/{id}.png - Individual thumbnail images
 *
 * ============================================================================
 * PREREQUISITES
 * ============================================================================
 *
 *   1. Google Cloud credentials for Vertex AI (Imagen)
 *   2. Set GOOGLE_APPLICATION_CREDENTIALS environment variable
 *   3. Optional: GOOGLE_CLOUD_PROJECT
 *
 * ============================================================================
 * COST ESTIMATION
 * ============================================================================
 *
 *   16 images x ~$0.04 each (Imagen 3.0) = ~$0.64 total
 *
 * ============================================================================
 */

import { TTIService, GoogleCloudTTIProvider } from '@loonylabs/tti-middleware';
import type { TTIRequest } from '@loonylabs/tti-middleware';

function createTTIService(): TTIService {
  const service = new TTIService();

  const projectId = process.env.GOOGLE_CLOUD_PROJECT;
  if (!projectId) {
    console.error('GOOGLE_CLOUD_PROJECT not set');
    process.exit(1);
  }

  const provider = new GoogleCloudTTIProvider({
    projectId,
    region: 'europe-west4',
  });

  service.registerProvider(provider);
  return service;
}

// Initialized in main() after loadEnv()
let ttiService: TTIService;

// Get directory name for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env / .env.local
function loadEnv() {
  const envFiles = [
    path.join(__dirname, '../.env'),
    path.join(__dirname, '../.env.local'),
  ];
  for (const envPath of envFiles) {
    if (fs.existsSync(envPath)) {
      const envConfig = fs.readFileSync(envPath, 'utf8');
      envConfig.split('\n').forEach((rawLine) => {
        const line = rawLine.replace(/\r$/, '');
        const match = line.match(/^([^=]+)=(.*)$/);
        if (match) {
          const key = match[1].trim();
          const value = match[2].trim().replace(/^['"](.*)['"]$/, '$1');
          if (!process.env[key]) {
            process.env[key] = value;
          }
        }
      });
      console.log(`.env file loaded: ${path.basename(envPath)}`);
    }
  }
}
loadEnv();

// =============================================================================
// Thumbnail Reference Definitions
// Each entry produces one reference image with a YouTube thumbnail-optimized prompt
// =============================================================================

interface ThumbnailRefDef {
  id: string;
  prompt: string;
}

const THUMBNAIL_REF_DEFS: ThumbnailRefDef[] = [
  // Character-focused
  {
    id: 'dramatic-portrait',
    prompt: 'A dramatic close-up portrait of a heroic character with intense eyes, cinematic lighting from the side, high contrast shadows, bokeh background with warm golden tones, YouTube thumbnail composition, bold and eye-catching, professional quality.',
  },
  {
    id: 'action-scene',
    prompt: 'A dynamic action scene with a character mid-leap over a fiery chasm, dramatic perspective from below, bold warm colors with orange and red, motion blur effects, epic scale, YouTube thumbnail composition with strong focal point.',
  },
  {
    id: 'mystery-silhouette',
    prompt: 'A mysterious silhouette of a figure standing in a dark doorway, dramatic backlighting with blue and purple tones, fog rolling at their feet, noir atmosphere, high contrast, YouTube thumbnail composition, suspenseful mood.',
  },

  // Kids / Storybook
  {
    id: 'bright-cartoon',
    prompt: 'A cheerful cartoon scene with bright vivid colors, a friendly animal character with big expressive eyes, rainbow sky background, bold simple shapes, children\'s book style, fun and inviting, YouTube thumbnail composition.',
  },
  {
    id: 'whimsical-adventure',
    prompt: 'A whimsical adventure scene with a magical floating island, sparkling fairy dust, enchanted trees with glowing leaves, pastel and bright colors mixed, wonder and excitement, children\'s storybook thumbnail style.',
  },

  // Cinematic / Mood
  {
    id: 'cinematic-landscape',
    prompt: 'An epic cinematic widescreen landscape with a lone traveler on a cliff edge, vast mountain vista with dramatic cloud formations, golden hour lighting, film grain, anamorphic lens flare, YouTube thumbnail composition.',
  },
  {
    id: 'dark-moody',
    prompt: 'A dark moody scene with a mysterious old library, candlelight casting dramatic shadows, ancient books and cobwebs, deep blues and warm amber highlights, gothic atmosphere, high contrast YouTube thumbnail style.',
  },
  {
    id: 'magical-glow',
    prompt: 'A magical scene with an open glowing spellbook, sparkles and light particles floating upward, enchanted forest background with bioluminescent plants, vibrant purple and teal colors, fantasy YouTube thumbnail composition.',
  },

  // Kids / Animal Emotions (Ages 3-10 — animal stories with a message)
  {
    id: 'cozy-animal-portrait',
    prompt: 'A warm close-up portrait of a cute baby bear cub with enormous expressive eyes looking directly at the viewer, soft golden backlight creating a halo effect, slightly tilted head showing curiosity and warmth, blurred meadow background with wildflowers, children\'s book illustration style, soft brushwork, inviting and heartwarming, YouTube thumbnail for kids ages 3-8.',
  },
  {
    id: 'woodland-storybook',
    prompt: 'A cozy woodland scene at golden hour with a small hedgehog and a rabbit sitting together under a large oak tree, dappled sunlight through leaves, toadstools and ferns, warm earth tones with pops of green, soft watercolor texture, children\'s storybook illustration, friendly and inviting atmosphere, YouTube thumbnail composition.',
  },
  {
    id: 'emotional-animal',
    prompt: 'A small shy lion cub sitting alone with ears down and a worried expression, looking up with big round glistening eyes, one paw reaching out tentatively, warm orange sunset background with soft bokeh, expressive body language showing vulnerability and courage, children\'s book illustration style, emotionally powerful YouTube thumbnail.',
  },
  {
    id: 'bedtime-glow',
    prompt: 'A cozy bedtime scene with a small owl chick nestled in a hollow tree trunk, warm moonlight streaming through the branches, tiny glowing fireflies scattered around, a soft blanket and a tiny book, deep blue night sky with stars, warm amber glow from inside the tree, peaceful and dreamy atmosphere, children\'s bedtime story YouTube thumbnail.',
  },
  {
    id: 'playful-watercolor',
    prompt: 'A cheerful turtle walking through a sunny meadow with butterflies and daisies, painted in loose playful watercolor style with visible brush strokes, splashes of bright yellow and green, happy upbeat mood, paper texture visible, hand-illustrated children\'s picture book aesthetic, YouTube thumbnail for kids, joyful and light.',
  },
  {
    id: 'brave-little-animal',
    prompt: 'A tiny determined mouse standing at the edge of a vast dark forest, looking up at enormous trees with a brave expression, dramatic scale contrast between small mouse and huge forest, a single ray of golden light illuminating the mouse, courage and determination, children\'s book illustration, emotional YouTube thumbnail for kids ages 4-10.',
  },

  // Abstract / Design
  {
    id: 'minimalist-bold',
    prompt: 'A minimalist composition with a single powerful object (a glowing sword) centered on a dark gradient background, clean design, dramatic spotlight from above, high contrast, bold and simple YouTube thumbnail style.',
  },
  {
    id: 'gradient-abstract',
    prompt: 'An abstract gradient background flowing from deep purple to vibrant orange, geometric light shapes floating, lens flare effects, modern design aesthetic, clean and bold YouTube thumbnail background style.',
  },
];

// =============================================================================
// Script Logic
// =============================================================================

async function generateThumbnailRef(
  def: ThumbnailRefDef,
  outputDir: string
): Promise<'ok' | 'skip' | 'fail'> {
  const filename = `${def.id}.png`;
  const outputPath = path.join(outputDir, filename);

  // Skip if file already exists
  if (fs.existsSync(outputPath)) {
    console.log(`   Skip ${def.id} (exists)`);
    return 'skip';
  }

  const request: TTIRequest = {
    prompt: def.prompt,
    model: 'gemini-flash-image',
    aspectRatio: '16:9', // YouTube thumbnail aspect ratio
    retry: {
      maxRetries: 6,           // More retries for batch generation
      delayMs: 2000,           // Start at 2s (not 1s)
      backoffMultiplier: 2.5,  // 2s → 5s → 12.5s → 31s (aggressive backoff)
      maxDelayMs: 60000,       // Cap at 60s
      jitter: true,
    },
  };

  try {
    const startTime = Date.now();
    const response = await ttiService.generate(request);
    const duration = Date.now() - startTime;

    const imageData = response.images[0]?.base64;
    if (!imageData) {
      console.error(`   FAIL ${def.id}: No image data in response`);
      return 'fail';
    }

    fs.writeFileSync(outputPath, Buffer.from(imageData, 'base64'));

    console.log(`   OK ${def.id} - ${duration}ms`);
    return 'ok';
  } catch (error) {
    console.error(`   FAIL ${def.id}:`, error instanceof Error ? error.message : error);
    return 'fail';
  }
}

async function main() {
  ttiService = createTTIService();

  console.log('='.repeat(60));
  console.log('Thumbnail Reference Image Generator for Scribomate');
  console.log('='.repeat(60));
  console.log(`Total thumbnails to generate: ${THUMBNAIL_REF_DEFS.length}`);
  console.log('='.repeat(60));

  // Create output directory
  const outputDir = path.join(__dirname, '../output/thumbnail-references');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  let successCount = 0;
  let skipCount = 0;
  let failCount = 0;

  for (const def of THUMBNAIL_REF_DEFS) {
    const result = await generateThumbnailRef(def, outputDir);
    if (result === 'ok') {
      successCount++;
      // 30s delay after successful generation to respect rate limits
      console.log(`   ... waiting 30s before next generation`);
      await new Promise((resolve) => setTimeout(resolve, 30000));
    } else if (result === 'skip') {
      skipCount++;
    } else {
      failCount++;
      // 60s delay after failure (rate limit cooldown)
      console.log(`   ... waiting 60s (rate limit cooldown)`);
      await new Promise((resolve) => setTimeout(resolve, 60000));
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log(`Success: ${successCount} | Skipped: ${skipCount} | Failed: ${failCount}`);
  console.log(`Output: ${outputDir}`);
  console.log('='.repeat(60));
}

main();
