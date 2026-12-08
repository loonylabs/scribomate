-- =============================================================================
-- Migration: Localized model descriptions in properties JSONB
-- =============================================================================
-- Adds properties.descriptions.{en,de} for user-facing model selector cards.
-- Frontend reads properties.descriptions?.[locale] with fallback to description.
-- =============================================================================

UPDATE cfg_models
SET properties = properties || '{"descriptions": {"en": "Fast and balanced — excellent quality for most tasks", "de": "Schnell & ausgewogen — top Qualität für den Alltag"}}'::jsonb,
    updated_at = now()
WHERE model_name = 'gemini-3-flash-preview'
  AND model_type = 'llm';

UPDATE cfg_models
SET properties = properties || '{"descriptions": {"en": "Most capable model — best results for complex creative work", "de": "Stärkstes Modell — beste Ergebnisse für komplexe kreative Aufgaben"}}'::jsonb,
    updated_at = now()
WHERE model_name = 'gemini-3.1-pro-preview'
  AND model_type = 'llm';

UPDATE cfg_models
SET properties = properties || '{"descriptions": {"en": "Ultra-fast and cost-efficient — ideal for simple tasks", "de": "Ultra-schnell & günstig — ideal für einfache Aufgaben"}}'::jsonb,
    updated_at = now()
WHERE model_name = 'gemini-3.1-flash-lite-preview'
  AND model_type = 'llm';
