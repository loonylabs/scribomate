import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

/**
 * ============================================================================
 * EU-Endpoint Probe — gemini-3.1-flash-image (Nano Banana 2 GA)
 * ============================================================================
 *
 * Walks through the EU Vertex AI regions one by one. Stops as soon as one
 * region accepts the GA model and returns an image. Logs the failure mode
 * for every rejected region (404 / NOT_FOUND / quota / auth / other).
 *
 * Bypasses @loonylabs/tti-middleware entirely: talks straight to
 * @google/genai. This is intentional — the middleware currently pins
 * gemini-3.1-flash-image to the `global` endpoint via availableRegions,
 * so testing through it would not actually exercise the EU paths.
 *
 * USAGE
 *   npx tsx scripts/mira-cards/test-eu-ga-endpoint.ts
 *
 * COST
 *   $0.067 per successful generation (Nano Banana 2 pricing).
 *   Rejected regions cost nothing — request never reaches the model.
 *
 * OUTPUT (on success)
 *   scripts/mira-cards/output/eu-probe/<region>.png
 *   scripts/mira-cards/output/eu-probe/result.json
 *
 * PREREQUISITES
 *   GOOGLE_CLOUD_PROJECT, GOOGLE_APPLICATION_CREDENTIALS
 *   Auto-loaded from .env / .env.local / .env.local.development.
 * ============================================================================
 */

const GA_MODEL_ID = 'gemini-3.1-flash-image';
const TEST_PROMPT = 'A small red apple on a wooden table, soft daylight, simple still life.';

// EU member states only — Switzerland (europe-west6), UK (europe-west2) excluded.
const EU_REGIONS = [
  'europe-west4',      // Netherlands (default primary)
  'europe-west1',      // Belgium
  'europe-west3',      // Frankfurt
  'europe-west9',      // Paris
  'europe-west8',      // Milan
  'europe-north1',     // Finland (Helsinki)
  'europe-central2',   // Warsaw
  'europe-southwest1', // Madrid
];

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
      if (line.startsWith('#') || line.trim() === '') return;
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

interface ProbeResult {
  region: string;
  status: 'success' | 'not-supported' | 'quota' | 'auth' | 'other';
  durationMs: number;
  errorMessage?: string;
  imageBytes?: number;
}

function classifyError(err: unknown): { status: ProbeResult['status']; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  // 404 / model-not-available patterns
  if (
    lower.includes('not found') ||
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('not supported') ||
    lower.includes('publisher model') ||
    lower.includes('does not exist') ||
    lower.includes('invalid argument') && lower.includes('model')
  ) {
    return { status: 'not-supported', message: msg };
  }
  // 429 / quota patterns
  if (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted') ||
    lower.includes('resource exhausted')
  ) {
    return { status: 'quota', message: msg };
  }
  // 401/403 / auth patterns — these are FATAL (no point continuing)
  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission') ||
    lower.includes('forbidden')
  ) {
    return { status: 'auth', message: msg };
  }
  return { status: 'other', message: msg };
}

async function probeRegion(
  projectId: string,
  region: string,
  outputDir: string,
): Promise<ProbeResult> {
  const startMs = Date.now();
  const client = new GoogleGenAI({
    vertexai: true,
    project: projectId,
    location: region,
  });

  try {
    const response = await client.models.generateContent({
      model: GA_MODEL_ID,
      contents: [{ role: 'user', parts: [{ text: TEST_PROMPT }] }],
      config: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio: '1:1' },
      },
    });

    const durationMs = Date.now() - startMs;

    // Walk candidates → parts → inlineData looking for image bytes.
    const candidates = response?.candidates as Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }> | undefined;
    let imageBase64: string | undefined;
    for (const cand of candidates ?? []) {
      for (const part of cand?.content?.parts ?? []) {
        if (part?.inlineData?.data) {
          imageBase64 = part.inlineData.data;
          break;
        }
      }
      if (imageBase64) break;
    }

    if (!imageBase64) {
      return {
        region,
        status: 'other',
        durationMs,
        errorMessage: 'No image bytes in response (200 OK but no inlineData)',
      };
    }

    const buffer = Buffer.from(imageBase64, 'base64');
    const imagePath = path.join(outputDir, `${region}.png`);
    fs.writeFileSync(imagePath, buffer);

    return {
      region,
      status: 'success',
      durationMs,
      imageBytes: buffer.byteLength,
    };
  } catch (err) {
    const durationMs = Date.now() - startMs;
    const { status, message } = classifyError(err);
    return { region, status, durationMs, errorMessage: message };
  }
}

async function main() {
  loadEnv();

  const projectId = process.env.GOOGLE_CLOUD_PROJECT;
  if (!projectId) {
    console.error('Missing GOOGLE_CLOUD_PROJECT env var.');
    process.exit(1);
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('Missing GOOGLE_APPLICATION_CREDENTIALS env var.');
    process.exit(1);
  }

  const outputDir = path.join(__dirname, 'output', 'eu-probe');
  fs.mkdirSync(outputDir, { recursive: true });

  console.log('='.repeat(70));
  console.log(`EU-Endpoint Probe — ${GA_MODEL_ID}`);
  console.log('='.repeat(70));
  console.log(`Project:     ${projectId}`);
  console.log(`Output dir:  ${path.relative(process.cwd(), outputDir)}`);
  console.log(`Regions:     ${EU_REGIONS.length} EU regions (sequential)`);
  console.log(`Strategy:    Stop on first success, otherwise traverse all.`);
  console.log('='.repeat(70));

  const results: ProbeResult[] = [];
  let firstSuccess: ProbeResult | null = null;

  for (let i = 0; i < EU_REGIONS.length; i++) {
    const region = EU_REGIONS[i]!;
    const progress = `[${i + 1}/${EU_REGIONS.length}]`;
    process.stdout.write(`\n${progress} ${region.padEnd(20)} probing... `);

    const result = await probeRegion(projectId, region, outputDir);
    results.push(result);

    switch (result.status) {
      case 'success':
        console.log(`OK  (${result.durationMs}ms, ${result.imageBytes} bytes)`);
        firstSuccess = result;
        break;
      case 'not-supported':
        console.log(`SKIP (model not supported, ${result.durationMs}ms)`);
        break;
      case 'quota':
        console.log(`QUOTA (${result.durationMs}ms) → ${result.errorMessage?.slice(0, 80)}`);
        break;
      case 'auth':
        console.log(`AUTH (${result.durationMs}ms) → ${result.errorMessage?.slice(0, 80)}`);
        console.log('\nFATAL: auth/permission error — aborting probe.');
        break;
      case 'other':
        console.log(`ERR  (${result.durationMs}ms) → ${result.errorMessage?.slice(0, 80)}`);
        break;
    }

    if (firstSuccess) break;
    if (result.status === 'auth') break;
  }

  const resultJson = {
    model: GA_MODEL_ID,
    project: projectId,
    timestamp: new Date().toISOString(),
    firstSuccess: firstSuccess?.region ?? null,
    results,
  };
  fs.writeFileSync(
    path.join(outputDir, 'result.json'),
    JSON.stringify(resultJson, null, 2) + '\n',
  );

  console.log('\n' + '='.repeat(70));
  if (firstSuccess) {
    console.log(`SUCCESS — ${firstSuccess.region} accepted the GA model.`);
    console.log(`Image saved: ${path.relative(process.cwd(), path.join(outputDir, firstSuccess.region + '.png'))}`);
    console.log(`This means availableRegions: ['${firstSuccess.region}', 'global'] is viable in the middleware.`);
  } else {
    console.log('NO EU REGION ACCEPTED gemini-3.1-flash-image.');
    console.log('Confirms current middleware stance: availableRegions: [\'global\'] only.');
  }
  console.log(`Results JSON: ${path.relative(process.cwd(), path.join(outputDir, 'result.json'))}`);
  console.log('='.repeat(70));

  process.exit(firstSuccess ? 0 : 2);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
