-- Migration: Add properties JSONB column to cfg_model_configs
-- Purpose: Enable enhanced badges (reasoning, custom categories) and simple mode configuration

-- Add the properties column
ALTER TABLE cfg_model_configs
ADD COLUMN IF NOT EXISTS properties JSONB DEFAULT '{}';

-- Set initial values for existing models

-- ================================
-- SIMPLE MODE MODELS (sorted by order)
-- ================================

-- Gemini 2.5 Flash Lite: Super Budget + Fast
UPDATE cfg_model_configs
SET properties = '{"badges": ["super-budget", "fast"], "simpleMode": {"order": 1}}'::jsonb
WHERE model_name = 'vertex/gemini-2.5-flash-lite@europe-central2';

-- Gemini 3 Flash: Allround + Budget
UPDATE cfg_model_configs
SET properties = '{"badges": ["allround", "budget", "fast"], "simpleMode": {"order": 2}}'::jsonb
WHERE model_name = 'vertex/gemini-3-flash-preview';

-- Gemini 3 Pro: Premium + Analytical + Reasoning
UPDATE cfg_model_configs
SET properties = '{"reasoning": true, "badges": ["premium", "analytical"], "simpleMode": {"order": 3}}'::jsonb
WHERE model_name = 'vertex/gemini-3-pro-preview';

-- ================================
-- OTHER ACTIVE MODELS (Badges only)
-- ================================

-- Claude Sonnet via Bedrock: Verbose + Reasoning
UPDATE cfg_model_configs
SET properties = '{"reasoning": true, "badges": ["verbose"]}'::jsonb
WHERE model_name = 'bedrock/claude-sonnet-4-5@eu-central-1';

-- Claude Haiku via Bedrock: Balanced
UPDATE cfg_model_configs
SET properties = '{"badges": ["balanced"]}'::jsonb
WHERE model_name = 'bedrock/claude-haiku-4-5@eu-central-1';

-- Gemini 2.5 Pro via Coding: Analytical + Reasoning
UPDATE cfg_model_configs
SET properties = '{"reasoning": true, "badges": ["analytical"]}'::jsonb
WHERE model_name = 'coding/gemini-2.5-pro@europe-central2';

-- GPT-5.1 via Azure: Verbose
UPDATE cfg_model_configs
SET properties = '{"badges": ["verbose"]}'::jsonb
WHERE model_name = 'azure/gpt-5.1@swedencentral';

-- GPT-5 Mini via Azure: Fast + Budget
UPDATE cfg_model_configs
SET properties = '{"badges": ["fast", "budget"]}'::jsonb
WHERE model_name = 'azure/gpt-5-mini@swedencentral';

-- ================================
-- INACTIVE MODELS (for future use)
-- ================================

-- Direct API models (currently inactive)
UPDATE cfg_model_configs
SET properties = '{"reasoning": true, "badges": ["verbose"]}'::jsonb
WHERE model_name = 'claude-sonnet-4-5-20250902';

UPDATE cfg_model_configs
SET properties = '{"badges": ["balanced"]}'::jsonb
WHERE model_name = 'claude-haiku-4-5-20251001';

UPDATE cfg_model_configs
SET properties = '{"reasoning": true, "badges": ["analytical"]}'::jsonb
WHERE model_name = 'gemini-2.5-pro';

UPDATE cfg_model_configs
SET properties = '{"reasoning": true, "badges": ["balanced"]}'::jsonb
WHERE model_name = 'gemini-2.5-flash';

UPDATE cfg_model_configs
SET properties = '{"badges": ["fast"]}'::jsonb
WHERE model_name = 'gemini-2.5-flash-lite';

UPDATE cfg_model_configs
SET properties = '{"reasoning": true, "badges": ["analytical"]}'::jsonb
WHERE model_name = 'gemini-3-pro-preview';

-- Add comment for documentation
COMMENT ON COLUMN cfg_model_configs.properties IS 'JSONB field for model-specific properties: reasoning (bool), badges (string[]), simpleMode ({order})';
