/**
 * Azure OpenAI smoke test (native) — validates AZURE_OPENAI_ENDPOINT/API_KEY + deployment,
 * without Requesty/cfg_models. Run: node eval/azure-smoke.mjs [deployment]
 */
import { config } from 'dotenv';
import { resolve } from 'path';
config({ path: resolve(process.cwd(), '.env.local') });

if (!process.env.AZURE_OPENAI_ENDPOINT || !process.env.AZURE_OPENAI_API_KEY) {
  console.error('❌ AZURE_OPENAI_ENDPOINT/API_KEY fehlen in .env.local');
  process.exit(1);
}
const deployment = process.argv[2] || 'o4-mini';
const { llmService, LLMProvider } = await import('@loonylabs/llm-middleware');

console.log(`▶ Azure-Smoke: deployment="${deployment}"`);
const res = await llmService.callWithSystemMessage(
  'Schreib einen einzigen, warmherzigen deutschen Satz über einen kleinen Drachen.',
  '',
  { provider: LLMProvider.AZURE_OPENAI, model: deployment, maxTokens: 1000 },
);
if (!res?.message?.content) {
  console.error('❌ Leere Antwort:', JSON.stringify(res));
  process.exit(1);
}
console.log('✅ ANTWORT:', res.message.content.trim().slice(0, 180));
console.log('📊 USAGE:', JSON.stringify(res.usage));
