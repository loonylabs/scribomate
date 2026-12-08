-- Eval harness: cfg_models rows for Requesty candidates (local, idempotent).
-- Gemini family + Kimi K2.5 use existing NATIVE rows (vertex/bedrock) — NOT here.
-- tier=NULL (occupies no production slot), required_role='admin' (does not show up in
-- user model pickers), display.evalOnly=true (marker). model_name = exact Requesty slug.
-- Apply: docker exec -i supabase_db_scribomate-backend psql -U postgres -d postgres < eval/cfg-models-seed.sql
-- ⚠️ Local dev rows. Do NOT push to prod via `db push`.

INSERT INTO cfg_models (model_name, provider, model_type, tier, active, required_role, capabilities, display) VALUES
('azure/gpt-4.1', 'requesty', 'llm', NULL, true, 'admin',
 '{"tools": true, "region": "eu", "vision": false, "pricing": {"inputPerMillion": 2.0, "outputPerMillion": 8.0}, "reasoning": false, "streaming": true, "temperature": {"max": 1.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.0, "balanced": 0.7, "creative": 0.85}}}'::jsonb,
 '{"evalOnly": true, "label": "GPT-4.1 (Eval/Requesty)"}'::jsonb),
('azure/gpt-4.1-mini@francecentral', 'requesty', 'llm', NULL, true, 'admin',
 '{"tools": true, "region": "eu", "vision": false, "pricing": {"inputPerMillion": 0.4, "outputPerMillion": 1.6}, "reasoning": false, "streaming": true, "temperature": {"max": 1.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.0, "balanced": 0.7, "creative": 0.85}}}'::jsonb,
 '{"evalOnly": true, "label": "GPT-4.1-mini (Eval/Requesty)"}'::jsonb),
('azure/o4-mini@swedencentral', 'requesty', 'llm', NULL, true, 'admin',
 '{"tools": true, "region": "eu", "vision": false, "pricing": {"inputPerMillion": 1.1, "outputPerMillion": 4.4}, "reasoning": true, "streaming": true, "temperature": {"max": 1.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.0, "balanced": 0.7, "creative": 0.85}}}'::jsonb,
 '{"evalOnly": true, "label": "o4-mini (Eval/Requesty) — HTTP500, ggf. ungenutzt"}'::jsonb),
('zai/GLM-5', 'requesty', 'llm', NULL, true, 'admin',
 '{"tools": true, "region": "eu", "vision": false, "pricing": {"inputPerMillion": 1.0, "outputPerMillion": 3.2}, "reasoning": true, "streaming": true, "temperature": {"max": 1.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.0, "balanced": 0.7, "creative": 0.85}}}'::jsonb,
 '{"evalOnly": true, "label": "GLM-5 (Eval/Requesty)"}'::jsonb),
('zai/GLM-4.7', 'requesty', 'llm', NULL, true, 'admin',
 '{"tools": true, "region": "eu", "vision": false, "pricing": {"inputPerMillion": 1.0, "outputPerMillion": 3.2}, "reasoning": true, "streaming": true, "temperature": {"max": 1.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.0, "balanced": 0.7, "creative": 0.85}}}'::jsonb,
 '{"evalOnly": true, "label": "GLM-4.7 (Eval/Requesty) — Preis TBD"}'::jsonb),
('novita/meta-llama/llama-4-maverick-17b-128e-instruct-fp8', 'requesty', 'llm', NULL, true, 'admin',
 '{"tools": true, "region": "eu", "vision": false, "pricing": {"inputPerMillion": 0.2, "outputPerMillion": 0.85}, "reasoning": false, "streaming": true, "temperature": {"max": 1.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.0, "balanced": 0.7, "creative": 0.85}}}'::jsonb,
 '{"evalOnly": true, "label": "Llama 4 Maverick (Eval/Requesty) — Approval nötig"}'::jsonb),
('minimax/minimax-m2.7', 'requesty', 'llm', NULL, true, 'admin',
 '{"tools": true, "region": "eu", "vision": false, "pricing": {"inputPerMillion": 0.3, "outputPerMillion": 1.2}, "reasoning": false, "streaming": true, "temperature": {"max": 1.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.0, "balanced": 0.7, "creative": 0.85}}}'::jsonb,
 '{"evalOnly": true, "label": "MiniMax M2.7 (Eval/Requesty) — Approval nötig"}'::jsonb)
ON CONFLICT (model_name) DO UPDATE SET
  provider = EXCLUDED.provider,
  capabilities = EXCLUDED.capabilities,
  required_role = EXCLUDED.required_role,
  display = EXCLUDED.display,
  active = true;

-- Inceptron candidate (NATIVE path, no Requesty markup). GLM-5.1-FP8, EU-resident.
-- Provider 'inceptron' requires migration 20260529120000_add_inceptron_provider.sql.
-- Auth via INCEPTRON_API_KEY, base URL via INCEPTRON_BASE_URL (.env.local).
INSERT INTO cfg_models (model_name, provider, model_type, tier, active, required_role, capabilities, display) VALUES
-- GLM-5.1-FP8 safety envelope (reasoning floor 'low' + temperature ceiling 0.7) is
-- enforced centrally in @loonylabs/llm-middleware >=2.31.0 (MODEL_SAFETY_PROFILES,
-- keyed on the model id), NOT via these capabilities — so no minReasoningEffort/
-- maxTemperature here. Background: GLM-5.1 returns empty content at reasoning='none'
-- and degenerates at temp>=1.0 (verified 2026-05-30).
('zai-org/GLM-5.1-FP8', 'inceptron', 'llm', NULL, true, 'admin',
 '{"tools": true, "region": "eu", "vision": false, "pricing": {"inputPerMillion": 1.0, "outputPerMillion": 3.2}, "reasoning": true, "streaming": true, "temperature": {"max": 1.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.0, "balanced": 0.7, "creative": 0.85}}}'::jsonb,
 '{"evalOnly": true, "label": "GLM-5.1 (Eval/Inceptron) — Preis TBD aus Inceptron-Dashboard"}'::jsonb),
-- Kimi K2.6 (EU-resident, ISO 27001; text/image/video → vision). Card prices (cache-read $0.25).
-- Smoke 2026-05-30: NO degeneration → no middleware safety profile needed (unlike GLM-5.1).
-- But reasoning-verbose (~7.3k tokens/mini task) + latency-heavy (occasional 504 timeouts).
('moonshotai/Kimi-K2.6', 'inceptron', 'llm', NULL, true, 'admin',
 '{"tools": true, "region": "eu", "vision": true, "pricing": {"inputPerMillion": 0.74, "outputPerMillion": 3.5}, "reasoning": true, "streaming": true, "temperature": {"max": 1.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.0, "balanced": 0.7, "creative": 0.85}}}'::jsonb,
 '{"evalOnly": true, "label": "Kimi K2.6 (Eval/Inceptron)"}'::jsonb)
ON CONFLICT (model_name) DO UPDATE SET
  provider = EXCLUDED.provider,
  capabilities = EXCLUDED.capabilities,
  required_role = EXCLUDED.required_role,
  display = EXCLUDED.display,
  active = true;
