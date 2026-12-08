-- -----------------------------------------------------------------------------
-- Add 'inceptron' to the cfg_models provider CHECK constraint.
--
-- Additive + dormant in prod (mirrors the Requesty/Azure wiring): the
-- InceptronProvider ships in @loonylabs/llm-middleware >=2.30.0 (OpenAI-compatible
-- serverless inference, Inceptron AB / Lund-SE, serving curated open-weight models
-- such as GLM-5.1-FP8 via Bearer auth). No production cfg_models row uses it yet —
-- the eval-harness seeds a local-only admin row for GLM-5.1 (see
-- eval/cfg-models-seed.sql). EU data residency is per-model (GLM-5.1 = EU).
--
-- Without this, inserting a provider='inceptron' row fails the
-- cfg_models_provider_check constraint.
-- -----------------------------------------------------------------------------

ALTER TABLE cfg_models
DROP CONSTRAINT IF EXISTS cfg_models_provider_check;

ALTER TABLE cfg_models
ADD CONSTRAINT cfg_models_provider_check
CHECK (provider IN (
  'anthropic', 'google', 'openai', 'ollama', 'requesty', 'inceptron',
  'azure', 'bedrock', 'vertex',
  'elevenlabs', 'playht', 'stability', 'midjourney', 'replicate',
  'edenai', 'fish-audio', 'inworld', 'gemini'
));
