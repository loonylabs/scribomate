/**
 * Probe: is `gemini-3.1-flash-tts-preview` available via Vertex AI in EU regions,
 * or only global/US? Sends a minimal TTS generateContent request per region
 * and reports the HTTP status.
 *   200      → model available in the region (EU residency possible)
 *   404      → model NOT available there ("Publisher Model not found")
 * Run: node eval/gemini-tts-region-probe.mjs
 */
import { config } from 'dotenv';
import { resolve } from 'path';
import { GoogleAuth } from 'google-auth-library';
config({ path: resolve(process.cwd(), '.env.local') });

const PROJECT = process.env.GOOGLE_CLOUD_PROJECT;
const KEYFILE = process.env.GOOGLE_APPLICATION_CREDENTIALS;
const MODEL = 'gemini-3.1-flash-tts-preview';
const REGIONS = ['europe-west4', 'europe-west1', 'europe-west3', 'us-central1']; // us-central1 = control

if (!PROJECT || !KEYFILE) {
  console.error('❌ GOOGLE_CLOUD_PROJECT / GOOGLE_APPLICATION_CREDENTIALS fehlen');
  process.exit(1);
}

const body = {
  contents: [{ role: 'user', parts: [{ text: 'Hallo.' }] }],
  generationConfig: {
    responseModalities: ['AUDIO'],
    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } },
  },
};

async function main() {
  const auth = new GoogleAuth({
    keyFile: resolve(process.cwd(), KEYFILE),
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  });
  const token = await (await auth.getClient()).getAccessToken();
  console.log(`▶ Gemini-TTS Region-Probe — model=${MODEL}, project=${PROJECT}\n`);

  for (const region of REGIONS) {
    const url = `https://${region}-aiplatform.googleapis.com/v1/projects/${PROJECT}/locations/${region}/publishers/google/models/${MODEL}:generateContent`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let verdict;
      if (res.ok) verdict = '✅ VERFÜGBAR (Audio generiert)';
      else if (res.status === 404) verdict = '❌ NICHT verfügbar (404 / model not found in region)';
      else verdict = `⚠️ HTTP ${res.status}`;
      const snippet = text.replace(/\s+/g, ' ').slice(0, 140);
      console.log(`  ${region.padEnd(14)} → HTTP ${res.status}  ${verdict}`);
      if (!res.ok) console.log(`     ${snippet}`);
    } catch (e) {
      console.log(`  ${region.padEnd(14)} → FEHLER: ${e.message}`);
    }
  }
}

main().catch((e) => {
  console.error('❌ Probe fehlgeschlagen:', e.message);
  process.exit(1);
});
