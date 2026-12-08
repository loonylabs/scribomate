import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

/**
 * ============================================================================
 * Style Reference Image Generator for Scribomate
 * ============================================================================
 *
 * Generates style reference images using TTI middleware.
 * Each image represents a distinct illustration style for users to select
 * as a visual guide for their book illustrations.
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *
 *   # Generate ALL styles with default model (gemini-flash)
 *   npx ts-node scripts/generate-style-references.ts
 *
 *   # Generate ALL styles with a specific model
 *   npx ts-node scripts/generate-style-references.ts --model gemini-pro
 *   npx ts-node scripts/generate-style-references.ts --model imagen-4
 *
 *   # Generate only the NEW children's book styles (6)
 *   npx ts-node scripts/generate-style-references.ts --only new
 *   npx ts-node scripts/generate-style-references.ts --only new --model imagen-4
 *
 *   # Force regeneration (overwrite existing files)
 *   npx ts-node scripts/generate-style-references.ts --force
 *
 * ============================================================================
 * OUTPUT
 * ============================================================================
 *
 *   ./output/style-references-{model}/{id}.png
 *
 *   Examples:
 *     ./output/style-references-gemini-flash/watercolor-nature.png
 *     ./output/style-references-gemini-pro/watercolor-nature.png
 *     ./output/style-references-imagen-4/watercolor-nature.png
 *
 *   Production folder (manually curate best results into here):
 *     ./output/style-references/
 *
 * ============================================================================
 * PREREQUISITES
 * ============================================================================
 *
 *   1. Google Cloud credentials for Vertex AI
 *   2. Set GOOGLE_APPLICATION_CREDENTIALS environment variable
 *   3. Optional: GOOGLE_CLOUD_PROJECT
 *
 * ============================================================================
 * SUPPORTED MODELS
 * ============================================================================
 *
 *   --model gemini-flash   (default) Fast & cheap, good quality
 *   --model gemini-pro     Higher quality, slower, more expensive
 *   --model imagen-4       Google Imagen 4 (when available)
 *
 * ============================================================================
 */

import { TTIService, GoogleCloudTTIProvider } from '@loonylabs/tti-middleware';
import type { TTIRequest } from '@loonylabs/tti-middleware';

// =============================================================================
// Model Configuration
// =============================================================================

interface ModelConfig {
  /** Display name for logging */
  displayName: string;
  /** Middleware model ID passed to TTI service */
  middlewareModelId: string;
  /** Output subfolder name */
  outputFolder: string;
  /** Delay between successful generations (ms) — rate limit protection */
  successDelayMs: number;
  /** Delay after failure (ms) — rate limit cooldown */
  failureDelayMs: number;
}

const MODEL_CONFIGS: Record<string, ModelConfig> = {
  'gemini-flash': {
    displayName: 'Gemini Flash Image',
    middlewareModelId: 'gemini-flash-image',
    outputFolder: 'style-references-gemini-flash',
    successDelayMs: 20_000,
    failureDelayMs: 30_000,
  },
  'gemini-pro': {
    displayName: 'Gemini Pro Image',
    middlewareModelId: 'gemini-pro-image',
    outputFolder: 'style-references-gemini-pro',
    successDelayMs: 25_000,
    failureDelayMs: 30_000,
  },
  'imagen-4': {
    displayName: 'Imagen 4',
    middlewareModelId: 'imagen-4',
    outputFolder: 'style-references-imagen-4',
    successDelayMs: 25_000,
    failureDelayMs: 30_000,
  },
};

const DEFAULT_MODEL = 'gemini-flash';

// =============================================================================
// Style Reference Definitions
// =============================================================================

interface StyleRefDef {
  id: string;
  prompt: string;
  /** Tag for filtering: 'original' = existing 24, 'new' = 6 replacement children's styles */
  group: 'original' | 'new';
}

const STYLE_REF_DEFS: StyleRefDef[] = [
  // ===== Traditional / Hand-drawn =====
  {
    id: 'watercolor-nature',
    group: 'original',
    prompt: 'A serene forest clearing with wildflowers and a small stream, painted in soft watercolor washes with visible paper texture, gentle color bleeding between hues, delicate botanical details, muted greens and warm golds.',
  },
  {
    id: 'pencil-sketch',
    group: 'original',
    prompt: 'A cozy cottage on a hillside with a winding path, rendered in detailed graphite pencil sketch, fine cross-hatching for shadows, clean linework, subtle tonal gradations, white paper background.',
  },
  {
    id: 'ink-wash',
    group: 'original',
    prompt: 'A misty mountain landscape with pine trees and a pagoda, painted in East-Asian sumi-e ink wash style, bold calligraphic brush strokes, dramatic gradients from black to grey, minimal composition with empty space.',
  },
  {
    id: 'oil-painting',
    group: 'original',
    prompt: 'A warm autumn village scene with cobblestone street and lanterns, painted in rich oil painting style with visible impasto brush strokes, warm golden light, deep saturated colors, classical composition.',
  },

  // ===== Children's Book / Storybook =====
  {
    id: 'storybook-classic',
    group: 'original',
    prompt: 'A whimsical treehouse in an old oak tree with tiny windows glowing, classic children\'s book illustration style, warm and inviting, soft edges, hand-painted feel, gentle earth tones with pops of color.',
  },
  {
    id: 'cartoon-bright',
    group: 'original',
    prompt: 'A cheerful playground with colorful slides and swings, bright cartoon style with bold black outlines, vivid primary colors, simple shapes, clean and playful, fun and energetic mood.',
  },
  {
    id: 'paper-collage',
    group: 'original',
    prompt: 'A friendly farm scene with barn and animals, cut-paper collage style with visible paper textures and layers, torn edges, overlapping colored shapes, handmade craft aesthetic, bold flat colors.',
  },
  {
    id: 'whimsical-folk',
    group: 'original',
    prompt: 'A garden with oversized flowers and a tiny door in a mushroom, folk art inspired illustration with decorative patterns, earthy palette with teal and terracotta accents, symmetrical compositions, ornamental borders.',
  },

  // ===== Modern / Digital =====
  {
    id: 'digital-vibrant',
    group: 'original',
    prompt: 'A futuristic cityscape at sunset with flying vehicles and neon signs, vibrant digital art with rich saturated colors, clean vector-like lines, dramatic lighting, cinematic composition, high contrast.',
  },
  {
    id: 'anime-soft',
    group: 'original',
    prompt: 'A peaceful cherry blossom garden with a stone bridge over a koi pond, soft anime art style, gentle pastel color palette, cel-shading, dreamy atmosphere, large expressive sky, delicate petal details.',
  },
  {
    id: 'pixel-art',
    group: 'original',
    prompt: 'A retro fantasy castle with towers and a dragon flying overhead, pixel art style with limited 16-color palette, chunky visible pixels, dithering patterns, nostalgic 16-bit video game aesthetic.',
  },
  {
    id: 'flat-vector',
    group: 'original',
    prompt: 'A modern city park with people walking dogs and riding bikes, clean flat vector illustration, geometric shapes, no gradients, bold solid colors, minimal shadows, contemporary graphic design style.',
  },

  // ===== Children's Book / Professional (Ages 4-14) =====
  {
    id: 'cozy-watercolor',
    group: 'original',
    prompt: 'A cozy blanket fort made of pillows and fairy lights with a steaming mug of cocoa and an open storybook, soft watercolor illustration with gentle pencil outlines, warm honey and amber tones, visible paper texture, delicate color washes with no hard edges, hand-painted children\'s book aesthetic.',
  },
  {
    id: 'chibi-kawaii',
    group: 'original',
    prompt: 'A kawaii candy garden with lollipop trees, a chocolate river, gummy bear bushes, and a pastel rainbow arch, cute kawaii illustration style with round bubbly shapes, oversized sparkling details, soft pastel pink and mint palette, clean outlines, Japanese-inspired children\'s book art.',
  },
  {
    id: 'polished-cartoon',
    group: 'original',
    prompt: 'A sunny forest clearing with a wooden treehouse, rope ladder, colorful bunting flags, and a winding path through bright green trees, professional children\'s book cartoon illustration with clean bold outlines, smooth warm color gradients, vibrant greens and earth tones, polished digital coloring, modern picture book quality.',
  },
  {
    id: 'fantasy-glow',
    group: 'original',
    prompt: 'A glowing enchanted book floating in a magical forest clearing with sparkles, tiny fireflies, glowing mushrooms, and a shimmering rainbow portal between ancient trees, polished fantasy illustration with luminous glow effects, rich jewel-tone colors, cinematic lighting, professional children\'s fantasy book quality.',
  },
  {
    id: 'comic-halftone',
    group: 'original',
    prompt: 'A neighborhood street with bicycles leaning against a fence, a treasure map pinned to a bulletin board, and a clubhouse with a hand-painted sign, comic book style illustration with bold black outlines, Ben-Day halftone dot patterns, bright primary colors, retro print texture, classic comic panel aesthetic.',
  },
  {
    id: 'graphic-novel',
    group: 'original',
    prompt: 'A rainy urban alley at dusk with graffiti-covered walls, glowing neon shop signs, puddles reflecting light, and a detective notebook on a wet crate, graphic novel illustration with detailed ink linework, atmospheric muted palette with teal and amber accents, cinematic shadows, young adult visual storytelling.',
  },
  {
    id: 'cinematic-ya',
    group: 'original',
    prompt: 'A rain-slicked city street at night with police tape, a flashlight beam cutting through fog, wet reflections on asphalt, and distant red and blue emergency lights, semi-realistic cinematic illustration with dramatic chiaroscuro lighting, photographic depth of field, moody blue and amber color grading, film poster quality.',
  },
  {
    id: 'sci-fi-digital',
    group: 'original',
    prompt: 'A futuristic tech lab with holographic floating displays, small hovering drones, glowing circuit board patterns on walls, and a robotic arm on a workbench, modern sci-fi digital illustration with neon cyan and magenta accents on dark background, clean vector-influenced lines, holographic UI elements, tech-forward aesthetic.',
  },

  // ===== Atmospheric / Mood =====
  {
    id: 'pastel-dreamy',
    group: 'original',
    prompt: 'A magical fairy garden with glowing lanterns floating among giant flowers, dreamy pastel illustration with soft pink, lavender, and mint tones, ethereal glow effects, gentle gradients, fantasy atmosphere.',
  },
  {
    id: 'gothic-dark',
    group: 'original',
    prompt: 'A gothic castle perched on a cliff under a stormy moonlit sky, dark moody illustration with deep shadows, dramatic contrast, muted purple and teal palette, atmospheric fog, ornate architectural details.',
  },
  {
    id: 'realistic-detailed',
    group: 'original',
    prompt: 'A detailed wildlife scene of a deer in a sunlit forest glade, photorealistic digital painting, intricate natural details, volumetric light rays, rich textures on bark and foliage, cinematic depth of field.',
  },
  {
    id: 'miniature-diorama',
    group: 'original',
    prompt: 'A tiny village inside a glass snow globe with miniature houses and trees, tilt-shift miniature diorama effect, shallow depth of field, warm cozy lighting, intricate small-scale details, handcrafted model aesthetic.',
  },

  // ===== NEW: Children's Book Styles (replacing 6 curated) =====
  {
    id: 'handpainted-animation',
    group: 'new',
    prompt: 'A magical enchanted forest with a sparkling waterfall and stepping stones across a clear brook, classic 2D hand-drawn feature animation style, flowing clean ink outlines with confident linework, rich gouache-like color fills, expressive organic shapes, lush hand-painted background with atmospheric depth and soft color gradients, golden hour lighting, 1990s golden age theatrical animation quality.',
  },
  {
    id: 'pixar-3d',
    group: 'new',
    prompt: 'A colorful toy workshop with wooden shelves full of handmade toys, a friendly robot on the workbench, and warm window light streaming in, stylised 3D animated-feature computer-generated rendering, smooth subsurface scattering on surfaces, soft global illumination, vibrant saturated colors, round appealing shapes, cinematic camera depth of field, high-quality CGI render.',
  },
  {
    id: 'ghibli-dreamy',
    group: 'new',
    prompt: 'A lush green hillside with a winding path leading to a small cottage, billowing cumulus clouds in a vast sky, wildflowers swaying in the breeze, dreamy hand-painted anime feature art style, hand-painted watercolor backgrounds, soft natural lighting, meticulous botanical detail, gentle earthy color palette, peaceful contemplative atmosphere, cel-shaded elements over painterly backgrounds.',
  },
  {
    id: 'crayon-kids',
    group: 'new',
    prompt: 'A sunny day at the beach with a sandcastle, colorful bucket and spade, seagulls and a smiling sun, drawn in authentic children\'s crayon and wax crayon style, visible waxy texture and uneven strokes, charming imperfect proportions, bright primary colors on white paper, naive art aesthetic, simple joyful composition like a 5-year-old\'s drawing but with artistic intent.',
  },
  {
    id: 'claymation-3d',
    group: 'new',
    prompt: 'A cozy bakery shop interior with bread loaves on shelves, a flour-dusted counter, and a brick oven with orange glow, claymation stop-motion animation style, visible clay fingerprint textures on all surfaces, slightly imperfect handcrafted shapes, warm matte lighting like a miniature set, plasticine material look.',
  },
  {
    id: 'retro-vintage',
    group: 'new',
    prompt: 'A charming neighborhood scene with a red bicycle, a mailbox, a friendly cat on a fence, and a tree with a tire swing, mid-century modern illustration style from the 1950s-1960s, limited retro color palette with teal, coral, mustard and cream, simplified geometric shapes, visible print texture with slight halftone grain.',
  },
  {
    id: 'enchanted-cgi',
    group: 'new',
    prompt: 'A magical ice palace on a snowy mountain peak with aurora borealis in the sky, glowing crystalline architecture and swirling snowflakes, modern polished 3D CGI feature animation style, elegant rendering with soft subsurface scattering on ice surfaces, magical sparkle particle effects, rich jewel-tone palette with icy blues and warm magentas, cinematic dramatic lighting, hyper-detailed fabric and material simulation, blockbuster animated fairy tale quality.',
  },
  {
    id: 'heroic-comic',
    group: 'new',
    prompt: 'A dramatic rooftop scene overlooking a city skyline at sunset with scattered debris and a billowing cape on a flagpole, classic 1960s-1970s American superhero comic book illustration style, bold black ink outlines with heavy crosshatching, Ben-Day dot patterns on flat color areas, limited four-color CMYK printing palette with bold reds blues and yellows, dramatic foreshortening and dynamic perspective, crackling energy effects in the sky, vintage newsprint texture and slight ink bleed, silver age comic book aesthetic.',
  },
  {
    id: 'brushy-storybook',
    group: 'new',
    prompt: 'A curious baby fox peeking around the corner of an old wooden fence in a countryside garden, sketchy illustrated children\'s book style with visible ink outlines and loose confident brushwork, textured feathery brush strokes for fur detail, muted earthy color palette with dusty blues tans and warm browns, painted wood grain textures in the background, single directional light source creating soft shadows, cartoon character proportions with oversized expressive eyes, hand-drawn quality with deliberate sketch marks visible, premium picture book illustration like a modern Caldecott winner.',
  },
  {
    id: 'polished-textured-cartoon',
    group: 'new',
    prompt: 'A small adventurous baby chick standing in a rustic wooden barn doorway looking at scratch marks on the wall, professional children\'s cartoon illustration with clean confident curved ink outlines, fully painted and filled color areas, controlled visible brush texture within colored shapes giving a handcrafted feel, warm muted earthy palette with tans browns and dusty blue-grey tones, detailed painted wood grain texture on barn walls, dramatic single directional light beam casting soft shadows, appealing rounded cartoon character proportions with large expressive eyes, rich textured background fully rendered, quality of animated children\'s TV show concept art or premium picture book, NOT sketchy or loose, polished but with visible traditional media brush character.',
  },
  {
    id: 'cinematic-storybook',
    group: 'new',
    prompt: 'A small fluffy baby owl perched on a mossy branch inside a sunlit hollow tree, golden light rays streaming through gaps in the bark, dust motes floating in the warm light, cinematic digital storybook painting style, large expressive glossy eyes with detailed reflections, semi-realistic soft feather textures with individual strands visible, warm golden amber and honey color palette, dramatic cinematic lighting with volumetric god rays, smooth polished digital brushwork with no visible outlines, shallow depth of field with soft bokeh background, emotionally expressive character, modern children\'s picture book illustration quality.',
  },
];

// =============================================================================
// CLI Argument Parsing
// =============================================================================

interface CliArgs {
  model: string;
  only: 'all' | 'new' | 'original';
  id?: string;
  force: boolean;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  const result: CliArgs = { model: DEFAULT_MODEL, only: 'all', force: false };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--model' && args[i + 1]) {
      result.model = args[i + 1];
      i++;
    } else if (args[i] === '--id' && args[i + 1]) {
      result.id = args[i + 1];
      i++;
    } else if (args[i] === '--only' && args[i + 1]) {
      const val = args[i + 1];
      if (val === 'new' || val === 'original' || val === 'all') {
        result.only = val;
      } else {
        console.error(`Invalid --only value: ${val}. Use: all, new, original`);
        process.exit(1);
      }
      i++;
    } else if (args[i] === '--force') {
      result.force = true;
    } else if (args[i] === '--help' || args[i] === '-h') {
      printHelp();
      process.exit(0);
    }
  }

  if (!MODEL_CONFIGS[result.model]) {
    console.error(`Unknown model: ${result.model}`);
    console.error(`Available models: ${Object.keys(MODEL_CONFIGS).join(', ')}`);
    process.exit(1);
  }

  if (result.id && !STYLE_REF_DEFS.find((d) => d.id === result.id)) {
    console.error(`Unknown style ID: ${result.id}`);
    console.error(`Available IDs: ${STYLE_REF_DEFS.map((d) => d.id).join(', ')}`);
    process.exit(1);
  }

  return result;
}

function printHelp() {
  console.log(`
Style Reference Image Generator

USAGE:
  npx ts-node scripts/generate-style-references.ts [OPTIONS]

OPTIONS:
  --model <name>    TTI model to use (default: ${DEFAULT_MODEL})
                    Available: ${Object.keys(MODEL_CONFIGS).join(', ')}
  --id <style-id>   Generate only ONE specific style by its ID
  --only <group>    Generate only a subset (default: all, ignored if --id is used)
                    all      - All ${STYLE_REF_DEFS.length} styles
                    new      - Only the 6 new children's book styles
                    original - Only the 24 original styles
  --force           Overwrite existing files (default: skip existing)
  --help, -h        Show this help

EXAMPLES:
  npx ts-node scripts/generate-style-references.ts
  npx ts-node scripts/generate-style-references.ts --id watercolor-nature
  npx ts-node scripts/generate-style-references.ts --model gemini-pro
  npx ts-node scripts/generate-style-references.ts --only new --model imagen-4
  npx ts-node scripts/generate-style-references.ts --force --model gemini-pro
  `);
}

// =============================================================================
// Script Logic
// =============================================================================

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

async function generateStyleRef(
  def: StyleRefDef,
  outputDir: string,
  modelConfig: ModelConfig,
  force: boolean
): Promise<'ok' | 'skip' | 'fail'> {
  const filename = `${def.id}.png`;
  const outputPath = path.join(outputDir, filename);

  // Skip if file already exists (unless --force)
  if (!force && fs.existsSync(outputPath)) {
    console.log(`   Skip ${def.id} (exists)`);
    return 'skip';
  }

  // Global prefix to prevent white borders on all generated images
  const EDGE_TO_EDGE_PREFIX = 'Full bleed illustration that fills the entire canvas to all edges with no white borders, margins or vignette. ';

  const request: TTIRequest = {
    prompt: EDGE_TO_EDGE_PREFIX + def.prompt,
    model: modelConfig.middlewareModelId,
    aspectRatio: '1:1',
    retry: {
      maxRetries: 5,
      delayMs: 2000,
      backoffMultiplier: 2.0,
      maxDelayMs: 60_000,
      jitter: true,
      timeoutMs: 240_000, // 4 minutes per attempt
      timeoutRetries: 3,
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
  loadEnv();

  const cliArgs = parseArgs();
  const modelConfig = MODEL_CONFIGS[cliArgs.model];

  ttiService = createTTIService();

  // Filter definitions by ID or group
  const defs = cliArgs.id
    ? STYLE_REF_DEFS.filter((d) => d.id === cliArgs.id)
    : cliArgs.only === 'all'
    ? STYLE_REF_DEFS
    : STYLE_REF_DEFS.filter((d) => d.group === cliArgs.only);

  console.log('='.repeat(60));
  console.log('Style Reference Image Generator for Scribomate');
  console.log('='.repeat(60));
  console.log(`Model:    ${modelConfig.displayName} (${modelConfig.middlewareModelId})`);
  if (cliArgs.id) {
    console.log(`Target:   ID: ${cliArgs.id}`);
  } else {
    console.log(`Group:    ${cliArgs.only} (${defs.length} styles)`);
  }
  console.log(`Force:    ${cliArgs.force ? 'yes (overwrite existing)' : 'no (skip existing)'}`);
  console.log('='.repeat(60));

  // Create output directory
  const outputDir = path.join(__dirname, '../output', modelConfig.outputFolder);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  console.log(`Output:   ${outputDir}\n`);

  let successCount = 0;
  let skipCount = 0;
  let failCount = 0;

  for (const def of defs) {
    const result = await generateStyleRef(def, outputDir, modelConfig, cliArgs.force);
    if (result === 'ok') {
      successCount++;
      await new Promise((resolve) => setTimeout(resolve, modelConfig.successDelayMs));
    } else if (result === 'skip') {
      skipCount++;
    } else {
      failCount++;
      await new Promise((resolve) => setTimeout(resolve, modelConfig.failureDelayMs));
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log(`Model:   ${modelConfig.displayName}`);
  console.log(`Success: ${successCount} | Skipped: ${skipCount} | Failed: ${failCount}`);
  console.log(`Output:  ${outputDir}`);
  console.log('='.repeat(60));
}

main();
