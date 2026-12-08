import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { TTIService, GoogleCloudTTIProvider } from '@loonylabs/tti-middleware';
import type { TTIRequest } from '@loonylabs/tti-middleware';
import { buildCardPrompt, CARD_ARCHETYPE_HINT } from './card-style';
import type { CardsFile, CardArchetype } from './cardTypes';

/**
 * ============================================================================
 * Story Spark — Single-Card Image Generator (Cards Mode, Style Iteration)
 * ============================================================================
 *
 * Generates ONE card hero image into a variant folder (cards-v1/cards-v2/…).
 * Sister CLI to generate-pitch-image.ts, with the iconic CARD_BASE_STYLE
 * instead of the scenic PITCH_BASE_STYLE.
 *
 * Reads card metadata from src/lib/data/mira-cards/cards.json and the
 * authored visual scene from card-scenes.json (only contains entries for
 * cards we've already authored — fail-fast if a card has no scene yet).
 *
 * For the full 38-card production batch, use generate-all-card-images.ts
 * (npm run card-images:batch — coming after style lock-in).
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   npm run card-image:test -- --id hero-dragon --variant cards-v1
 *   npm run card-image:test -- --id virtue-courage --variant cards-v2
 *   npm run card-image:test -- --list
 *
 * ============================================================================
 * OUTPUT
 * ============================================================================
 *
 *   ./scripts/mira-cards/output/<variant>/<id>.png
 *   ./scripts/mira-cards/output/<variant>/<id>.prompt.txt
 *
 * ============================================================================
 */

const MODELS: Record<string, string> = {
  'imagen-4-ultra': 'imagen-4-ultra',
  'imagen-4-standard': 'imagen-4',
  'imagen-4-fast': 'imagen-4-fast',
};

const DEFAULT_MODEL = 'imagen-4-ultra';

interface CliArgs {
  id?: string;
  variant: string;
  model: string;
  list: boolean;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  const result: CliArgs = { variant: 'cards-v1', model: DEFAULT_MODEL, list: false };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--id' && args[i + 1]) {
      result.id = args[i + 1];
      i++;
    } else if (args[i] === '--variant' && args[i + 1]) {
      result.variant = args[i + 1];
      i++;
    } else if (args[i] === '--model' && args[i + 1]) {
      result.model = args[i + 1];
      i++;
    } else if (args[i] === '--list') {
      result.list = true;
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
Story Spark — Single-Card Image Generator (Style Iteration)

USAGE:
  npm run card-image:test -- --id <cardId> [--variant <vN>] [--model <m>]
  npm run card-image:test -- --list

OPTIONS:
  --id <cardId>      Card ID from cards.json (must have a scene in card-scenes.json)
  --variant <vN>     Output subfolder (default: cards-v1)
  --model <m>        Imagen variant (default: ${DEFAULT_MODEL})
  --list             Print all card IDs with archetype tag
  --help, -h         Show this help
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

async function main() {
  loadEnv();
  const cli = parseArgs();

  const cardsPath = path.join(__dirname, '../../src/lib/data/mira-cards/cards.json');
  const scenesPath = path.join(__dirname, 'card-scenes.json');
  const cardsFile = JSON.parse(fs.readFileSync(cardsPath, 'utf8')) as CardsFile;
  const scenes = JSON.parse(fs.readFileSync(scenesPath, 'utf8')) as Record<string, string>;
  const cards = cardsFile.cards;

  if (cli.list) {
    console.log(`All cards (${cards.length}):  [✓ = has scene authored]`);
    for (const c of cards) {
      const has = c.id in scenes ? '✓' : ' ';
      console.log(`  ${has} ${c.archetype.padEnd(9)} ${c.id.padEnd(28)} | ${c.i18n.de.name}`);
    }
    process.exit(0);
  }

  if (!cli.id) {
    console.error('Missing --id. Use --list to see available cards.');
    process.exit(1);
  }
  const card = cards.find((c) => c.id === cli.id);
  if (!card) {
    console.error(`Card "${cli.id}" not found in cards.json`);
    process.exit(1);
  }
  const scene = scenes[cli.id];
  if (!scene) {
    console.error(`No scene description for "${cli.id}" in card-scenes.json — add it first.`);
    process.exit(1);
  }

  const prompt = buildCardPrompt(scene, card.archetype as CardArchetype);
  const middlewareModelId = MODELS[cli.model]!;

  const outputDir = path.join(__dirname, 'output', cli.variant);
  fs.mkdirSync(outputDir, { recursive: true });
  const imagePath = path.join(outputDir, `${cli.id}.png`);
  const promptPath = path.join(outputDir, `${cli.id}.prompt.txt`);

  console.log('='.repeat(70));
  console.log(`Card:      ${cli.id}  (${card.archetype})`);
  console.log(`Name:      ${card.i18n.de.name} / ${card.i18n.en.name}`);
  console.log(`Archetype: ${card.archetype} → "${CARD_ARCHETYPE_HINT[card.archetype as CardArchetype]}"`);
  console.log(`Variant:   ${cli.variant}`);
  console.log(`Model:     ${cli.model} (${middlewareModelId})`);
  console.log(`Output:    ${path.relative(process.cwd(), imagePath)}`);
  console.log('='.repeat(70));

  const service = createTTIService();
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

  const startMs = Date.now();
  let response;
  try {
    response = await service.generate(request);
  } catch (e) {
    console.error('Generation failed:', e instanceof Error ? e.message : e);
    process.exit(1);
  }
  const durationMs = Date.now() - startMs;

  const imageData = response.images[0]?.base64;
  if (!imageData) {
    console.error('No image data returned from TTI service.');
    process.exit(1);
  }
  fs.writeFileSync(imagePath, Buffer.from(imageData, 'base64'));
  fs.writeFileSync(promptPath, prompt + '\n');
  console.log(`OK — ${durationMs}ms`);
  console.log(`     Image:  ${path.relative(process.cwd(), imagePath)}`);
  console.log(`     Prompt: ${path.relative(process.cwd(), promptPath)}`);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
