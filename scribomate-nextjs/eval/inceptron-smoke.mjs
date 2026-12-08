/**
 * Inceptron smoke test (layer 1): validates key + connectivity + model ID —
 * WITHOUT a Scribomate use case/cfg_models (isolates the provider, like smoke.mjs for Requesty).
 *
 * Run:   node eval/inceptron-smoke.mjs [model] [maxTokens]
 *        (INCEPTRON_API_KEY/BASE_URL/MODEL are loaded from .env.local — the key stays local)
 *
 * Success = a German answer + token usage. 401 = wrong key, 404 = unknown model ID.
 *
 * IMPORTANT: reasoningEffort='low'. GLM-5.1 is a hybrid reasoning model and returns
 * EMPTY content at 'none' (it still thinks, but discards the visible output) —
 * verified 2026-05-29. 'low' reliably returns prose (+ thinking in message.thinking).
 */
import { config } from 'dotenv';
import { resolve } from 'path';

config({ path: resolve(process.cwd(), '.env.local') });

if (!process.env.INCEPTRON_API_KEY) {
  console.error('❌ INCEPTRON_API_KEY fehlt in .env.local');
  process.exit(1);
}

const model = process.argv[2] || process.env.INCEPTRON_MODEL || 'zai-org/GLM-5.1-FP8';
const { llmService, LLMProvider } = await import('@loonylabs/llm-middleware');

console.log(`▶ Inceptron-Smoke: ${model} @ ${process.env.INCEPTRON_BASE_URL ?? '(default)'}`);
const res = await llmService.callWithSystemMessage(
  'Schreib einen einzigen, warmherzigen deutschen Satz über einen kleinen Drachen.',
  '',
  { provider: LLMProvider.INCEPTRON, model, maxTokens: Number(process.argv[3]) || 1500, temperature: 0.7, reasoningEffort: 'low' },
);

if (!res?.message?.content) {
  console.error('❌ Leere Antwort:', JSON.stringify(res));
  process.exit(1);
}
console.log('✅ ANTWORT:', res.message.content.trim());
console.log('📊 USAGE:', JSON.stringify(res.usage));
