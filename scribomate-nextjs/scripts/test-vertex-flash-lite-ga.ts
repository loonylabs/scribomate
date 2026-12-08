/**
 * Standalone smoke-test for `gemini-3.1-flash-lite` (GA) via Vertex AI.
 *
 * Bypasses our codebase entirely — direct REST call to the Vertex generateContent
 * endpoint with the service-account JWT. Goal: prove which (region × model)
 * combinations actually work, so we can fix our DB regionRotation config.
 *
 * Run from `scribomate-nextjs/`:
 *   npx tsx scripts/test-vertex-flash-lite-ga.ts
 */

import { GoogleAuth } from 'google-auth-library';
import * as fs from 'fs';
import * as path from 'path';

const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT ?? '';
if (!PROJECT_ID) throw new Error('Set GOOGLE_CLOUD_PROJECT to your Google Cloud project id.');
const MODELS_TO_TEST = [
  'gemini-3.1-flash-lite',           // GA name (May 7, 2026)
  'gemini-3.1-flash-lite-preview',   // Preview (still active until May 25)
];
const LOCATIONS_TO_TEST = [
  'global',
  'us-central1',
  'europe-west4',
  'europe-west1',
];

interface VertexResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  error?: { code: number; message: string; status: string };
}

async function callVertex(
  accessToken: string,
  location: string,
  model: string,
): Promise<{ ok: boolean; status: number; preview: string }> {
  const host = location === 'global'
    ? 'aiplatform.googleapis.com'
    : `${location}-aiplatform.googleapis.com`;

  const url = `https://${host}/v1/projects/${PROJECT_ID}/locations/${location}/publishers/google/models/${model}:generateContent`;

  const body = {
    contents: [
      {
        role: 'user',
        parts: [{ text: 'Say "ok" and nothing else.' }],
      },
    ],
    generationConfig: {
      maxOutputTokens: 16,
      temperature: 0,
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  let preview = text.slice(0, 240).replace(/\n/g, ' ');

  if (res.ok) {
    try {
      const data = JSON.parse(text) as VertexResponse;
      const reply = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '<empty>';
      preview = `reply="${reply.trim()}"`;
    } catch {
      // keep raw preview
    }
  }

  return { ok: res.ok, status: res.status, preview };
}

async function main() {
  const credPath = path.resolve(process.cwd(), 'vertex-ai-service-account.json');
  if (!fs.existsSync(credPath)) {
    throw new Error(`Service account file not found: ${credPath}`);
  }

  const auth = new GoogleAuth({
    keyFile: credPath,
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  });
  const client = await auth.getClient();
  const tokenResponse = await client.getAccessToken();
  const accessToken = tokenResponse.token;
  if (!accessToken) {
    throw new Error('Failed to obtain access token');
  }

  console.log(`Project: ${PROJECT_ID}`);
  console.log(`Auth token acquired (${accessToken.length} chars)\n`);

  console.log('| location       | model                            | status | preview');
  console.log('|----------------|----------------------------------|--------|--------');

  for (const model of MODELS_TO_TEST) {
    for (const location of LOCATIONS_TO_TEST) {
      try {
        const r = await callVertex(accessToken, location, model);
        const flag = r.ok ? '✅' : '❌';
        console.log(
          `| ${location.padEnd(14)} | ${model.padEnd(32)} | ${flag} ${String(r.status).padEnd(3)} | ${r.preview}`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.log(
          `| ${location.padEnd(14)} | ${model.padEnd(32)} | ❌ ERR | ${msg.slice(0, 200)}`,
        );
      }
    }
  }
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
