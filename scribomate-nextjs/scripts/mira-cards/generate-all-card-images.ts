import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { TTIService, GoogleCloudTTIProvider } from '@loonylabs/tti-middleware';
import type { TTIRequest } from '@loonylabs/tti-middleware';
import { buildCardPrompt } from './card-style';
import type { CardsFile, CardEntry, CardArchetype } from './cardTypes';

/**
 * ============================================================================
 * Story Spark — Batch Card Image Generator (Cards Mode, Production)
 * ============================================================================
 *
 * Generates all 38 Cards-mode hero images to a single production folder.
 * Sister to generate-all-pitch-images.ts, with the iconic CARD_BASE_STYLE
 * + 3:4 portrait aspect ratio.
 *
 *   Resume-safe: skips cards whose PNG already exists.
 *   To regenerate one: delete the .png (and optionally tweak the scene text
 *                       in card-scenes.json), then re-run.
 *   To regenerate all: --force
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   npm run card-images:batch                       # generate all missing
 *   npm run card-images:batch -- --limit 10         # cap at 10 per run
 *   npm run card-images:batch -- --id hero-dragon   # one specific (skip if exists)
 *   npm run card-images:batch -- --id virtue-courage --force   # force one
 *   npm run card-images:batch -- --force            # regenerate everything (!)
 *   npm run card-images:batch -- --dry              # print plan, no API calls
 *
 * ============================================================================
 * OUTPUT
 * ============================================================================
 *
 *   ./scripts/mira-cards/output/cards-production/<id>.png
 *   ./scripts/mira-cards/output/cards-production/<id>.prompt.txt
 *
 * ============================================================================
 * COST
 * ============================================================================
 *
 *   Imagen 4 Ultra: $0.06 per image. 38 cards = $2.28 total fresh batch.
 *   Skipped cards cost nothing.
 *
 * ============================================================================
 */

const MODELS: Record<string, string> = {
  'imagen-4-ultra': 'imagen-4-ultra',
  'imagen-4-standard': 'imagen-4',
  'imagen-4-fast': 'imagen-4-fast',
  /** Gemini 2.5 Flash Image ("Nano Banana") — older cheap variant. */
  'gemini-flash-image': 'gemini-flash-image',
  /** Gemini 3 Pro Image (preview) — high-quality but expensive. */
  'gemini-pro-image': 'gemini-pro-image',
  /** Gemini 3.1 Flash Image (preview) — current default. Newer, cheaper,
   *  and better than the other Gemini image variants. */
  'gemini-flash-image-2': 'gemini-flash-image-2',
};

// Imagen 4 Ultra stays the default — Gemini 3.1 Flash was tried on a few
// stubborn prompts but produced inconsistent framing (rounded corners,
// different spotlight style) compared to the 62 other Imagen-rendered
// cards. Style consistency wins over occasional prompt-honour misses.
// Pass --model gemini-flash-image-2 to opt into Gemini for an individual
// card if needed for debugging.
const DEFAULT_MODEL = 'imagen-4-ultra';
const DEFAULT_DELAY_MS = 3000;
const OUTPUT_SUBDIR = 'cards-production';

interface CliArgs {
  id?: string;
  model: string;
  limit?: number;
  delayMs: number;
  force: boolean;
  dry: boolean;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  const result: CliArgs = {
    model: DEFAULT_MODEL,
    delayMs: DEFAULT_DELAY_MS,
    force: false,
    dry: false,
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--id' && args[i + 1]) {
      result.id = args[i + 1];
      i++;
    } else if (args[i] === '--model' && args[i + 1]) {
      result.model = args[i + 1];
      i++;
    } else if (args[i] === '--limit' && args[i + 1]) {
      const n = parseInt(args[i + 1], 10);
      if (!Number.isFinite(n) || n < 1) {
        console.error(`Invalid --limit: ${args[i + 1]}`);
        process.exit(1);
      }
      result.limit = n;
      i++;
    } else if (args[i] === '--delay' && args[i + 1]) {
      const n = parseInt(args[i + 1], 10);
      if (!Number.isFinite(n) || n < 0) {
        console.error(`Invalid --delay: ${args[i + 1]}`);
        process.exit(1);
      }
      result.delayMs = n;
      i++;
    } else if (args[i] === '--force') {
      result.force = true;
    } else if (args[i] === '--dry') {
      result.dry = true;
    } else if (args[i] === '--help' || args[i] === '-h') {
      printHelp();
      process.exit(0);
    }
  }
  if (!MODELS[result.model]) {
    console.error(`Unknown model: ${result.model}. Available: ${Object.keys(MODELS).join(', ')}`);
    process.exit(1);
  }
  return result;
}

function printHelp() {
  console.log(`
Story Spark — Batch Card Image Generator

USAGE:
  npm run card-images:batch [-- OPTIONS]

OPTIONS:
  --id <cardId>      Generate only ONE card (skip if exists unless --force)
  --limit <N>        Max number of NEW images per run (skipped don't count)
  --model <m>        Imagen variant (default: ${DEFAULT_MODEL})
  --delay <ms>       Sleep between successful generations (default: ${DEFAULT_DELAY_MS}ms)
  --force            Overwrite existing files (DANGEROUS without --id)
  --dry              Print plan, don't call API
  --help, -h         Show this help

EXAMPLES:
  # First-ever batch — all 38 fresh ($2.28)
  npm run card-images:batch

  # Top up the next 10 missing after a partial first run
  npm run card-images:batch -- --limit 10

  # Regenerate ONE card after editing its scene in card-scenes.json
  npm run card-images:batch -- --id virtue-courage --force

  # Plan-only — see what would happen, no API cost
  npm run card-images:batch -- --dry
`);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadEnv() {
  const envFiles = [
    path.join(__dirname, '../../.env'),
    path.join(__dirname, '../../.env.local'),
    path.join(__dirname, '../../.env.local.development'),
  ];
  for (const envPath of envFiles) {
    if (!fs.existsSync(envPath)) continue;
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
    console.log(`[env] loaded ${path.basename(envPath)}`);
  }
}

function createTTIService(): TTIService {
  const projectId = process.env.GOOGLE_CLOUD_PROJECT;
  if (!projectId) {
    console.error('Missing GOOGLE_CLOUD_PROJECT env var.');
    process.exit(1);
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('Missing GOOGLE_APPLICATION_CREDENTIALS env var.');
    process.exit(1);
  }
  const service = new TTIService();
  const provider = new GoogleCloudTTIProvider({ projectId, region: 'europe-west4' });
  service.registerProvider(provider);
  return service;
}

interface GenStats {
  generated: number;
  skipped: number;
  failed: { id: string; error: string }[];
}

/**
 * Filename stem comes from image_path (e.g. "cards/hero-unicorn-senna.webp"
 * → "hero-unicorn-senna"), NOT from card.id. This lets the persona name
 * ride along in the filename without changing the card ID (which is the
 * DB reference key for owned cards).
 */
function fileStemForCard(card: CardEntry): string {
  return path.basename(card.image_path, '.webp');
}

async function generateOne(
  service: TTIService,
  card: CardEntry,
  scene: string,
  middlewareModelId: string,
  outputDir: string,
): Promise<{ ok: true; durationMs: number } | { ok: false; error: string }> {
  const prompt = buildCardPrompt(scene, card.archetype as CardArchetype);
  const stem = fileStemForCard(card);
  const imagePath = path.join(outputDir, `${stem}.png`);
  const promptPath = path.join(outputDir, `${stem}.prompt.txt`);

  const request: TTIRequest = {
    prompt,
    model: middlewareModelId,
    aspectRatio: '3:4',
    retry: {
      maxRetries: 5,
      delayMs: 2000,
      backoffMultiplier: 2.0,
      maxDelayMs: 60_000,
      jitter: true,
      timeoutMs: 240_000,
      timeoutRetries: 2,
    },
  };

  try {
    const startMs = Date.now();
    const response = await service.generate(request);
    const durationMs = Date.now() - startMs;
    const imageData = response.images[0]?.base64;
    if (!imageData) return { ok: false, error: 'No image data in response' };
    fs.writeFileSync(imagePath, Buffer.from(imageData, 'base64'));
    fs.writeFileSync(promptPath, prompt + '\n');
    return { ok: true, durationMs };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function main() {
  loadEnv();
  const cli = parseArgs();

  const cardsPath = path.join(__dirname, '../../src/lib/data/mira-cards/cards.json');
  const scenesPath = path.join(__dirname, 'card-scenes.json');
  const cardsFile = JSON.parse(fs.readFileSync(cardsPath, 'utf8')) as CardsFile;
  const scenes = JSON.parse(fs.readFileSync(scenesPath, 'utf8')) as Record<string, string>;
  const cards = cardsFile.cards;

  const outputDir = path.join(__dirname, 'output', OUTPUT_SUBDIR);
  fs.mkdirSync(outputDir, { recursive: true });

  const candidates = cli.id ? cards.filter((c) => c.id === cli.id) : cards;
  if (cli.id && candidates.length === 0) {
    console.error(`Card ID not found: ${cli.id}`);
    process.exit(1);
  }

  const middlewareModelId = MODELS[cli.model]!;

  interface PlanItem {
    card: CardEntry;
    scene: string;
    skip: boolean;
    skipReason?: string;
  }
  const plan: PlanItem[] = [];
  for (const card of candidates) {
    const scene = scenes[card.id];
    if (!scene) {
      plan.push({ card, scene: '', skip: true, skipReason: `no scene in card-scenes.json` });
      continue;
    }
    const imagePath = path.join(outputDir, `${fileStemForCard(card)}.png`);
    if (!cli.force && fs.existsSync(imagePath)) {
      plan.push({ card, scene, skip: true, skipReason: 'already exists' });
      continue;
    }
    plan.push({ card, scene, skip: false });
  }

  const toGenerate = plan.filter((p) => !p.skip);
  const willSkip = plan.filter((p) => p.skip);
  const limited = cli.limit ? toGenerate.slice(0, cli.limit) : toGenerate;
  const cappedOut = cli.limit ? toGenerate.slice(cli.limit) : [];

  console.log('='.repeat(70));
  console.log(`Story Spark — Batch Card Image Generator`);
  console.log('='.repeat(70));
  console.log(`Model:       ${cli.model} (${middlewareModelId})`);
  console.log(`Output dir:  ${path.relative(process.cwd(), outputDir)}`);
  console.log(`Delay:       ${cli.delayMs}ms between successful generations`);
  console.log(`Total pool:  ${candidates.length} cards`);
  console.log(`Will skip:   ${willSkip.length}  (${willSkip.filter((p) => p.skipReason === 'already exists').length} existing, ${willSkip.length - willSkip.filter((p) => p.skipReason === 'already exists').length} other)`);
  console.log(`Will gen:    ${limited.length}${cli.limit ? `  (capped from ${toGenerate.length} by --limit ${cli.limit})` : ''}`);
  if (cappedOut.length > 0) {
    console.log(`Capped out:  ${cappedOut.length}  (will run on next invocation)`);
  }
  const estCostUsd = (limited.length * 0.06).toFixed(2);
  console.log(`Est. cost:   $${estCostUsd}  (Imagen 4 Ultra @ $0.06/image)`);
  console.log('='.repeat(70));

  if (cli.dry) {
    console.log('\nDRY RUN — would generate:');
    for (const item of limited) {
      console.log(`  + ${item.card.id.padEnd(28)} (${item.card.archetype})`);
    }
    if (willSkip.length > 0) {
      console.log('\nDRY RUN — would skip:');
      for (const item of willSkip) {
        console.log(`  - ${item.card.id.padEnd(28)} (${item.skipReason})`);
      }
    }
    console.log('\nNo API calls made.');
    process.exit(0);
  }

  if (limited.length === 0) {
    console.log('\nNothing to do.');
    if (willSkip.length > 0) console.log('All requested cards already exist (use --force to regenerate).');
    process.exit(0);
  }

  const service = createTTIService();
  const stats: GenStats = { generated: 0, skipped: willSkip.length, failed: [] };

  for (let i = 0; i < limited.length; i++) {
    const item = limited[i]!;
    const progress = `[${i + 1}/${limited.length}]`;
    console.log(`\n${progress} ${item.card.id} — ${item.card.archetype}`);
    const result = await generateOne(service, item.card, item.scene, middlewareModelId, outputDir);
    if (result.ok) {
      stats.generated++;
      console.log(`${progress} OK — ${result.durationMs}ms`);
    } else {
      stats.failed.push({ id: item.card.id, error: result.error });
      console.error(`${progress} FAIL — ${result.error}`);
    }
    if (i < limited.length - 1 && cli.delayMs > 0) {
      await sleep(cli.delayMs);
    }
  }

  console.log('\n' + '='.repeat(70));
  console.log(`DONE — generated: ${stats.generated}, skipped: ${stats.skipped}, failed: ${stats.failed.length}`);
  if (stats.failed.length > 0) {
    console.log('\nFailures (re-run to retry):');
    for (const f of stats.failed) {
      console.log(`  - ${f.id}: ${f.error}`);
    }
  }
  if (cappedOut.length > 0) {
    console.log(`\n${cappedOut.length} card(s) capped out by --limit. Re-run to continue.`);
  }
  console.log('='.repeat(70));
  process.exit(stats.failed.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
