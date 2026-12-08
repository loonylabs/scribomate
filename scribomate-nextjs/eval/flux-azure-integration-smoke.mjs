/**
 * Integration smoke: generates an image via the INSTALLED
 * @loonylabs/tti-middleware (1.15.0) with the new cfg_models model ID
 * `flux-2-pro-azure` and shows the reference-image-dependent price calculation
 * (exactly the formula from src/lib/tti/ttiQuota.ts).
 *
 * Run: node eval/flux-azure-integration-smoke.mjs
 * Env (from .env.local): AZURE_FOUNDRY_* with fallback to AZURE_OPENAI_*.
 */
import { config } from 'dotenv';
import { resolve } from 'path';
import * as fs from 'fs';
import { AzureFoundryProvider } from '@loonylabs/tti-middleware';
config({ path: resolve(process.cwd(), '.env.local') });

const endpoint = process.env.AZURE_FOUNDRY_ENDPOINT || process.env.AZURE_OPENAI_ENDPOINT || '';
const apiKey = process.env.AZURE_FOUNDRY_API_KEY || process.env.AZURE_OPENAI_API_KEY || '';
if (!endpoint || !apiKey) {
  console.error('❌ AZURE_(FOUNDRY|OPENAI)_ENDPOINT/API_KEY fehlen in .env.local');
  process.exit(1);
}

// Pricing from the migration row (capabilities.pricing) + ttiQuota formula.
const CREDITS_PER_DOLLAR = 100_000; // src/lib/quota/constants.ts
const OFFSET_CREDITS = 500;          // EXPORT_CONFIG.pricing.image.offsetCredits
const PER_IMAGE = 0.03;
const PER_REF = 0.015;
const credits = (refCount) =>
  Math.ceil((PER_IMAGE + PER_REF * refCount) * CREDITS_PER_DOLLAR) + OFFSET_CREDITS;

async function main() {
  console.log('▶ FLUX-Azure Integration-Smoke (installiertes tti-middleware)');
  console.log('  model: flux-2-pro-azure');

  console.log('\n── Reference-aware Pricing (effectiveTTIPerImageDollars) ──');
  for (const n of [0, 1, 2, 8]) {
    console.log(`  ${n} Ref-Image(s) → $${(PER_IMAGE + PER_REF * n).toFixed(3)} → ${credits(n).toLocaleString('en-US')} Credits`);
  }

  console.log('\n── Live-Generierung (1 Bild, kein Ref) ──');
  const provider = new AzureFoundryProvider({ endpoint, apiKey });
  const t = Date.now();
  const res = await provider.generate({
    model: 'flux-2-pro-azure',
    prompt: 'A friendly orange cat sitting, flat vector illustration, white background',
    aspectRatio: '1:1',
    retry: false,
  });
  const img = res.images[0];
  console.log(`  ✅ OK in ${Date.now() - t}ms — provider=${res.metadata.provider}, model=${res.metadata.model}, base64=${img.base64?.length} chars, type=${img.contentType}`);

  const outDir = resolve(process.cwd(), 'eval', 'output');
  fs.mkdirSync(outDir, { recursive: true });
  const out = resolve(outDir, 'flux-2-pro-azure-integration.jpg');
  fs.writeFileSync(out, Buffer.from(img.base64, 'base64'));
  console.log(`  💾 ${out}`);
}

main().catch((e) => {
  console.error('❌ Smoke fehlgeschlagen:', e.name, e.message);
  process.exit(1);
});
