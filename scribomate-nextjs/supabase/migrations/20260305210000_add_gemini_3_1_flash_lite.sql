-- Add gemini-3.1-flash-lite-preview and deactivate gemini-2.5-flash-lite

-- 1. Insert gemini-3.1-flash-lite-preview (idempotent)
INSERT INTO cfg_models (
  model_name, provider, active, description,
  quality_score, speed_score, cost_score,
  model_family, model_type, required_role,
  properties, capabilities
) VALUES (
  'gemini-3.1-flash-lite-preview',
  'vertex',
  true,
  'Gemini 3.1 Flash Lite Preview — ultra-fast, cost-efficient. 1M context, 64K output. Thinking levels supported.',
  5,   -- quality: significant upgrade from 2.5 flash lite (was 3)
  10,  -- speed: 363 tok/s, 2.5x faster than 2.5 Flash
  10,  -- cost: $0.25/1M input, $1.50/1M output — extremely cheap
  'gemini-3.1-flash-lite',
  'llm',
  'user',
  '{"badges": ["super-budget", "fast"], "reasoning": true, "simpleMode": {"order": 1}}'::jsonb,
  '{
    "tools": true,
    "vision": true,
    "streaming": true,
    "pricing": {
      "inputPerMillion": 0.25,
      "outputPerMillion": 1.50
    },
    "temperature": {
      "min": 0.0,
      "max": 2.0,
      "default": 0.7,
      "presets": {
        "balanced": 0.7,
        "creative": 1.0,
        "wild": 1.3
      }
    },
    "regionRotation": {
      "regions": [],
      "fallback": "global",
      "alwaysTryFallback": true
    }
  }'::jsonb
) ON CONFLICT (model_name) DO NOTHING;

-- 2. Deactivate gemini-2.5-flash-lite
UPDATE cfg_models
SET active = false, updated_at = now()
WHERE model_name = 'gemini-2.5-flash-lite';
