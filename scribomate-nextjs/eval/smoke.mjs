/**
 * Requesty smoke test (layer 1): validates key + EU aggregator connectivity +
 * a model slug — WITHOUT a Scribomate use case/cfg_models (isolates the provider).
 *
 * Run:   node eval/smoke.mjs [slug]
 *        (REQUESTY_API_KEY is loaded from .env.local — the key stays local)
 *
 * Success = a German answer + token usage. Error 401 = wrong key,
 * 404 = slug does not exist on Requesty.
 */
import { config } from 'dotenv';
import { resolve } from 'path';

config({ path: resolve(process.cwd(), '.env.local') });

if (!process.env.REQUESTY_API_KEY) {
  console.error('❌ REQUESTY_API_KEY fehlt in .env.local');
  process.exit(1);
}

const slug = process.argv[2] || 'azure/gpt-4.1';
const { llmService, LLMProvider } = await import('@loonylabs/llm-middleware');

console.log(`▶ Requesty-Smoke: ${slug}`);
const res = await llmService.callWithSystemMessage(
  'Schreib einen einzigen, warmherzigen deutschen Satz über einen kleinen Drachen.',
  '',
  // reasoning opt-in: `node eval/smoke.mjs <slug> <maxTokens> reason` (off otherwise —
  // non-reasoning models like gpt-4.1 reject reasoning_effort with HTTP 500).
  { provider: LLMProvider.REQUESTY, model: slug, maxTokens: Number(process.argv[3]) || 400, temperature: 0.7, ...(process.argv[4] === 'reason' ? { reasoningEffort: 'none' } : {}) },
);

if (!res?.message?.content) {
  console.error('❌ Leere Antwort:', JSON.stringify(res));
  process.exit(1);
}
console.log('✅ ANTWORT:', res.message.content.trim());
console.log('📊 USAGE:', JSON.stringify(res.usage));
