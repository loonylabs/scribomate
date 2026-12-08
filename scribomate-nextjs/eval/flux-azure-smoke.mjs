/**
 * FLUX-on-Azure-Foundry smoke — validates the FLUX.2-pro deployment on the
 * Microsoft Foundry resource (DataZoneStandard, germanywestcentral) via the
 * BFL provider-specific API. ABOVE ALL IT ANSWERS: is the response SYNCHRONOUS
 * (image directly in the POST) or ASYNCHRONOUS (id + polling_url, like BFL direct)?
 * That decides the provider architecture in @loonylabs/tti-middleware.
 *
 * Run:   node eval/flux-azure-smoke.mjs [model-path]
 *        node eval/flux-azure-smoke.mjs flux-2-pro      (default)
 *        node eval/flux-azure-smoke.mjs flux-pro-1.1
 *
 * Env (from .env.local — same resource as the Azure OpenAI deployment):
 *   AZURE_OPENAI_ENDPOINT  e.g. https://your-azure-resource.services.ai.azure.com
 *   AZURE_OPENAI_API_KEY   resource key (Bearer)
 *   Optional override:     AZURE_FOUNDRY_ENDPOINT / AZURE_FOUNDRY_API_KEY
 */
import { config } from 'dotenv';
import { resolve } from 'path';
config({ path: resolve(process.cwd(), '.env.local') });

const endpoint = (
  process.env.AZURE_FOUNDRY_ENDPOINT || process.env.AZURE_OPENAI_ENDPOINT || ''
).replace(/\/+$/, '');
const apiKey = process.env.AZURE_FOUNDRY_API_KEY || process.env.AZURE_OPENAI_API_KEY || '';

if (!endpoint || !apiKey) {
  console.error('❌ AZURE_(FOUNDRY|OPENAI)_ENDPOINT/API_KEY fehlen in .env.local');
  process.exit(1);
}

const modelPath = process.argv[2] || 'flux-2-pro';
const apiVersion = 'preview';
const url = `${endpoint}/providers/blackforestlabs/v1/${modelPath}?api-version=${apiVersion}`;

// model-path → public model name for the `model` field in the body
const MODEL_NAME = {
  'flux-2-pro': 'FLUX.2-pro',
  'flux-2-flex': 'FLUX.2-flex',
  'flux-kontext-pro': 'FLUX.1-Kontext-pro',
  'flux-pro-1.1': 'FLUX-1.1-pro',
};

const authHeaders = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${apiKey}`,
};

/** Truncates long strings (base64/URLs) for the console. */
function preview(value, max = 120) {
  if (typeof value !== 'string') return value;
  return value.length > max ? `${value.slice(0, max)}… (${value.length} chars)` : value;
}

/** Describes the top-level structure of a JSON response without flooding the console. */
function describeShape(obj) {
  if (obj === null || typeof obj !== 'object') return preview(obj);
  if (Array.isArray(obj)) return obj.map(describeShape);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object') out[k] = Array.isArray(v) ? `[${v.length} items]` : '{…}';
    else out[k] = preview(v);
  }
  return out;
}

async function pollUntilReady(pollingUrl, { intervalMs = 1500, maxWaitMs = 120000 } = {}) {
  const deadline = Date.now() + maxWaitMs;
  let waited = false;
  while (Date.now() < deadline) {
    if (waited) await new Promise((r) => setTimeout(r, intervalMs));
    waited = true;
    const res = await fetch(pollingUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}`, accept: 'application/json' },
    });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      console.log(`   poll → HTTP ${res.status}, non-JSON:`, preview(text));
      continue;
    }
    console.log(`   poll → HTTP ${res.status}, status="${data.status}"`);
    if (data.status === 'Ready') return data;
    if (['Error', 'Task not found', 'Request Moderated', 'Content Moderated'].includes(data.status)) {
      throw new Error(`Polling endete mit status="${data.status}"`);
    }
  }
  throw new Error(`Polling-Timeout nach ${maxWaitMs}ms`);
}

async function main() {
  console.log('▶ FLUX-Azure-Smoke');
  console.log('  endpoint :', endpoint);
  console.log('  model    :', modelPath, `(model="${MODEL_NAME[modelPath] || modelPath}")`);
  console.log('  url      :', url);

  const body = {
    model: MODEL_NAME[modelPath] || modelPath,
    prompt: 'A photograph of a red fox in an autumn forest, soft morning light',
    width: 1024,
    height: 1024,
    output_format: 'jpeg',
    num_images: 1,
  };

  const t0 = Date.now();
  const res = await fetch(url, { method: 'POST', headers: authHeaders, body: JSON.stringify(body) });
  const raw = await res.text();
  const ms = Date.now() - t0;

  console.log(`\n── POST-Response (HTTP ${res.status}, ${ms}ms) ──`);
  if (!res.ok) {
    console.error('❌ Fehler-Body:', preview(raw, 800));
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    console.error('❌ Antwort ist kein JSON:', preview(raw, 800));
    process.exit(1);
  }

  console.log('  Top-Level-Shape:', JSON.stringify(describeShape(data), null, 2));

  // ── Determine sync vs. async ──────────────────────────────────────────────
  const isAsync = Boolean(data.polling_url || (data.id && data.status && !data.result));
  if (isAsync) {
    console.log('\n🔁 ASYNC erkannt (id/polling_url vorhanden) — polle bis Ready…');
    const final = await pollUntilReady(data.polling_url);
    console.log('  Ready-Shape:', JSON.stringify(describeShape(final), null, 2));
    const sample = final.result?.sample;
    console.log(sample ? `✅ Bild-URL: ${preview(sample)}` : '⚠️ Kein result.sample gefunden');
    console.log('\n📌 ERGEBNIS: Foundry-BFL-API verhält sich ASYNCHRON (submit+poll, wie BFL-direkt).');
  } else {
    // Synchronous: the image sits directly in the POST body. Probe the possible shapes.
    const imageUrl =
      data.url ||
      data.result?.sample ||
      data.data?.[0]?.url ||
      null;
    const imageB64 =
      data.b64_json ||
      data.data?.[0]?.b64_json ||
      data.image ||
      null;
    console.log('\n⚡ SYNC erkannt (Bild direkt in der POST-Response).');
    if (imageUrl) console.log(`✅ Bild-URL: ${preview(imageUrl)}`);
    else if (imageB64) console.log(`✅ Bild base64: ${preview(imageB64)}`);
    else console.log('⚠️ Weder url noch b64 in erwarteten Feldern — siehe Shape oben.');
    console.log('\n📌 ERGEBNIS: Foundry-BFL-API verhält sich SYNCHRON (ein POST, kein Poll).');
  }
}

main().catch((err) => {
  console.error('❌ Smoke fehlgeschlagen:', err.message);
  process.exit(1);
});
