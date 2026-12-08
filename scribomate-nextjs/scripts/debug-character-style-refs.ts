/**
 * ============================================================================
 * Debug Script: Character Image Style Reference Testing
 * ============================================================================
 *
 * Tests different prompt formulations for character image generation
 * with style reference images to determine which phrasing best transfers
 * the visual style to the generated character portrait.
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *   npx tsx scripts/debug-character-style-refs.ts
 *
 *   Options:
 *     --style <id>        Style reference ID (default: comic-halftone)
 *     --style2 <id>       Optional second style reference ID
 *     --variants <ids>    Comma-separated variant IDs to run (default: all)
 *     --dry               Dry run - log prompts without generating images
 *     --prompt <text>     Custom character prompt (overrides default)
 *
 *   Examples:
 *     npx tsx scripts/debug-character-style-refs.ts --style comic-halftone
 *     npx tsx scripts/debug-character-style-refs.ts --style watercolor-nature --style2 cozy-watercolor
 *     npx tsx scripts/debug-character-style-refs.ts --variants v1,v3,v5
 *     npx tsx scripts/debug-character-style-refs.ts --dry
 *     npx tsx scripts/debug-character-style-refs.ts --prompt "Full-body portrait of a tall elf warrior..."
 *
 * ============================================================================
 * OUTPUT
 * ============================================================================
 *
 *   ./output/debug-style-refs/{style}-{variant}.png
 *   ./output/debug-style-refs/results.md   (comparison summary)
 *
 * ============================================================================
 * COST
 * ============================================================================
 *
 *   ~$0.04 per image (gemini-flash-image)
 *   Default: 6 variants = ~$0.24
 *
 * ============================================================================
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { TTIService, GoogleCloudTTIProvider } from '@loonylabs/tti-middleware';
import type { TTIRequest } from '@loonylabs/tti-middleware';

// =============================================================================
// Setup
// =============================================================================

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STYLE_REF_DIR = path.join(__dirname, '../output/style-references');

// Load env BEFORE anything else (same as generate-style-references.ts)
loadEnv();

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

// =============================================================================
// Default Test Character (from the failing log)
// =============================================================================

const DEFAULT_CHARACTER_PROMPT =
  'Full-body portrait of an ethereal, shimmering being resembling a floating, sparkling crystal. ' +
  'It has numerous delicate, long tentacles that glow with rainbow colors in the light. ' +
  'Its form is fluid and translucent, with no distinct limbs or face, only a soft, humming aura. ' +
  'The character has a friendly, approachable expression. whimsical. ' +
  'No background or simple solid color background. High quality, detailed illustration.';

const DEFAULT_STYLE_LINE = 'Style: whimsical and fantastical.';

// =============================================================================
// Prompt Variants
// =============================================================================

interface PromptVariant {
  id: string;
  label: string;
  /** Build the final prompt given the character prompt, style line, and number of style ref images */
  buildPrompt: (charPrompt: string, styleLine: string, refCount: number) => string;
}

const PROMPT_VARIANTS: PromptVariant[] = [
  // V1: Current character-image behavior (simple prefix)
  {
    id: 'v1-current',
    label: 'Current: "Use the reference image(s) as visual style guides"',
    buildPrompt: (charPrompt, styleLine, refCount) =>
      `Use the reference image${refCount > 1 ? 's' : ''} as visual style guide${refCount > 1 ? 's' : ''}.\n\n${charPrompt}\n\n${styleLine}`,
  },

  // V2: Moment-image style (explicit FIRST/SECOND labeling)
  {
    id: 'v2-labeled',
    label: 'Moment-style: "STYLE REFERENCES: FIRST and SECOND reference images"',
    buildPrompt: (charPrompt, styleLine, refCount) => {
      const refLabel =
        refCount > 1
          ? 'STYLE REFERENCES: FIRST and SECOND reference images (use as visual style guides only, NOT as character references)'
          : 'STYLE REFERENCE: FIRST reference image (use as visual style guide only, NOT as a character reference)';
      return `${refLabel}\n\n${charPrompt}\n\n${styleLine}`;
    },
  },

  // V3: Stronger instruction - "match the art style exactly"
  {
    id: 'v3-match-exactly',
    label: 'Strong: "MATCH the art style of the reference images EXACTLY"',
    buildPrompt: (charPrompt, styleLine, refCount) =>
      `IMPORTANT: MATCH the art style of the reference image${refCount > 1 ? 's' : ''} EXACTLY. ` +
      `Use ${refCount > 1 ? 'them' : 'it'} as the definitive visual style guide — replicate the line work, coloring technique, shading, and overall aesthetic.\n\n${charPrompt}\n\n${styleLine}`,
  },

  // V4: Style-first with explicit "draw in this style"
  {
    id: 'v4-draw-in-style',
    label: 'Draw-in-style: "Draw the following character in the EXACT style shown in the reference"',
    buildPrompt: (charPrompt, styleLine, refCount) =>
      `Draw the following character in the EXACT art style shown in the reference image${refCount > 1 ? 's' : ''}. ` +
      `The reference image${refCount > 1 ? 's show' : ' shows'} the target art style — copy its visual technique, NOT its content.\n\n${charPrompt}\n\n${styleLine}`,
  },

  // V5: Style embedded in the character prompt itself
  {
    id: 'v5-inline-style',
    label: 'Inline: Style instruction woven into the character prompt',
    buildPrompt: (charPrompt, styleLine, _refCount) =>
      `${charPrompt}\n\nRender this character using the EXACT same art style, color palette, line work, and shading technique as shown in the provided reference image(s). ${styleLine}`,
  },

  // V6: Negative instruction approach
  {
    id: 'v6-negative',
    label: 'Negative: "Do NOT use the reference for content, ONLY for style"',
    buildPrompt: (charPrompt, styleLine, refCount) =>
      `STYLE REFERENCE${refCount > 1 ? 'S' : ''}: The provided reference image${refCount > 1 ? 's are' : ' is'} ONLY for art style guidance.\n` +
      `- DO copy: line work, coloring technique, shading, texture, overall aesthetic\n` +
      `- DO NOT copy: characters, objects, scene content\n\n` +
      `CHARACTER TO DRAW:\n${charPrompt}\n\n${styleLine}`,
  },
];

// =============================================================================
// CLI Parsing
// =============================================================================

interface CLIArgs {
  styleId: string;
  styleId2?: string;
  variants: string[];
  dry: boolean;
  customPrompt?: string;
}

function parseCLI(): CLIArgs {
  const args = process.argv.slice(2);
  const result: CLIArgs = {
    styleId: 'pencil-sketch', //comic-halftone, flat-vector, paper-collage
    variants: PROMPT_VARIANTS.map((v) => v.id),
    dry: false,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--style':
        result.styleId = args[++i];
        break;
      case '--style2':
        result.styleId2 = args[++i];
        break;
      case '--variants':
        result.variants = args[++i].split(',');
        break;
      case '--dry':
        result.dry = true;
        break;
      case '--prompt':
        result.customPrompt = args[++i];
        break;
    }
  }

  return result;
}

// =============================================================================
// Image Loading
// =============================================================================

function loadLocalStyleReference(styleId: string): { base64: string; mimeType: string } | null {
  const filePath = path.join(STYLE_REF_DIR, `${styleId}.png`);
  if (!fs.existsSync(filePath)) {
    console.error(`Style reference not found: ${filePath}`);
    return null;
  }
  const data = fs.readFileSync(filePath);
  return {
    base64: data.toString('base64'),
    mimeType: 'image/png',
  };
}

// =============================================================================
// Main
// =============================================================================

async function main() {
  const cli = parseCLI();

  console.log('='.repeat(70));
  console.log('Debug: Character Image Style Reference Testing');
  console.log('='.repeat(70));
  console.log(`Style reference 1: ${cli.styleId}`);
  if (cli.styleId2) console.log(`Style reference 2: ${cli.styleId2}`);
  console.log(`Variants to test:  ${cli.variants.join(', ')}`);
  console.log(`Dry run:           ${cli.dry}`);
  console.log('='.repeat(70));

  // Load style reference image(s)
  const styleRefs: Array<{ base64: string; mimeType: string }> = [];
  const ref1 = loadLocalStyleReference(cli.styleId);
  if (!ref1) {
    console.error('Cannot proceed without style reference image');
    process.exit(1);
  }
  styleRefs.push(ref1);

  if (cli.styleId2) {
    const ref2 = loadLocalStyleReference(cli.styleId2);
    if (ref2) styleRefs.push(ref2);
  }

  console.log(`Loaded ${styleRefs.length} style reference image(s)\n`);

  // Prepare output directory
  const outputDir = path.join(__dirname, '../output/debug-style-refs');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Build TTI service
  let ttiService: TTIService | null = null;
  if (!cli.dry) {
    ttiService = createTTIService();
  }

  const charPrompt = cli.customPrompt || DEFAULT_CHARACTER_PROMPT;
  const styleLine = DEFAULT_STYLE_LINE;

  // Filter variants
  const selectedVariants = PROMPT_VARIANTS.filter((v) => cli.variants.includes(v.id));
  if (selectedVariants.length === 0) {
    console.error('No matching variants found. Available:', PROMPT_VARIANTS.map((v) => v.id).join(', '));
    process.exit(1);
  }

  // Results for summary
  const results: Array<{
    variantId: string;
    label: string;
    prompt: string;
    status: 'ok' | 'fail' | 'dry';
    durationMs?: number;
    outputFile?: string;
  }> = [];

  for (const variant of selectedVariants) {
    const prompt = variant.buildPrompt(charPrompt, styleLine, styleRefs.length);
    const outputFile = `${cli.styleId}-${variant.id}.png`;
    const outputPath = path.join(outputDir, outputFile);

    console.log(`\n--- ${variant.id}: ${variant.label} ---`);

    // Skip if already generated
    if (fs.existsSync(outputPath)) {
      console.log(`   Skip ${variant.id} (exists: ${outputFile})`);
      results.push({ variantId: variant.id, label: variant.label, prompt, status: 'ok', outputFile });
      continue;
    }

    console.log(`Prompt (first 300 chars):\n${prompt.substring(0, 300)}...\n`);

    if (cli.dry) {
      console.log('   [DRY RUN] Skipping image generation');
      results.push({ variantId: variant.id, label: variant.label, prompt, status: 'dry' });
      continue;
    }

    // Build TTI request
    const referenceImages = styleRefs.map((ref) => ({
      base64: ref.base64,
      mimeType: ref.mimeType,
    }));

    const request: TTIRequest = {
      prompt,
      model: 'gemini-flash-image',
      aspectRatio: '1:1',
      retry: true,
      referenceImages,
    };

    try {
      const startTime = Date.now();
      const response = await ttiService!.generate(request);
      const duration = Date.now() - startTime;

      const imageData = response.images[0]?.base64;
      if (!imageData) {
        console.error(`   FAIL: No image data in response`);
        results.push({ variantId: variant.id, label: variant.label, prompt, status: 'fail' });
        continue;
      }

      fs.writeFileSync(outputPath, Buffer.from(imageData, 'base64'));
      console.log(`   OK - ${duration}ms → ${outputFile}`);
      results.push({
        variantId: variant.id,
        label: variant.label,
        prompt,
        status: 'ok',
        durationMs: duration,
        outputFile,
      });

      // Rate limit delay
      await new Promise((resolve) => setTimeout(resolve, 25000));
    } catch (error) {
      console.error(`   FAIL:`, error instanceof Error ? error.message : error);
      results.push({ variantId: variant.id, label: variant.label, prompt, status: 'fail' });
      await new Promise((resolve) => setTimeout(resolve, 30000));
    }
  }

  // Write results summary
  const summaryPath = path.join(outputDir, 'results.md');
  const summaryLines = [
    '# Style Reference Debug Results',
    '',
    `**Date**: ${new Date().toISOString()}`,
    `**Style Reference**: ${cli.styleId}${cli.styleId2 ? ` + ${cli.styleId2}` : ''}`,
    `**Character Prompt**: ${charPrompt.substring(0, 100)}...`,
    '',
    '## Variants Tested',
    '',
  ];

  for (const r of results) {
    summaryLines.push(`### ${r.variantId} — ${r.label}`);
    summaryLines.push('');
    summaryLines.push(`- **Status**: ${r.status}`);
    if (r.durationMs) summaryLines.push(`- **Duration**: ${r.durationMs}ms`);
    if (r.outputFile) summaryLines.push(`- **Output**: ${r.outputFile}`);
    summaryLines.push('');
    summaryLines.push('**Full Prompt:**');
    summaryLines.push('```');
    summaryLines.push(r.prompt);
    summaryLines.push('```');
    summaryLines.push('');
  }

  fs.writeFileSync(summaryPath, summaryLines.join('\n'));

  console.log('\n' + '='.repeat(70));
  console.log(`Results: ${results.filter((r) => r.status === 'ok').length} ok | ${results.filter((r) => r.status === 'fail').length} fail | ${results.filter((r) => r.status === 'dry').length} dry`);
  console.log(`Summary: ${summaryPath}`);
  console.log(`Images:  ${outputDir}`);
  console.log('='.repeat(70));
}

main();
