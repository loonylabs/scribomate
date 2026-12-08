-- Character-Data Schema Split — Persona/Visual Domain Separation
--
-- BEFORE: cnt_entities.data is flat. Top-level keys mix Persona (traits,
-- speakingStyle) with Visual (appearance, bodyType, clothing, …). Two
-- write paths (Whiteboard-Concept-Extract + Illustration-Visual-Extract)
-- contend for the same flat keys, so the second writer destroys the
-- first writer's data — most painfully, Visual-Extract overwrites
-- traits[] with English visual cues, which then poisons the Voice-
-- Pipeline's input.
--
-- AFTER: cnt_entities.data has nested sub-objects:
--   - data.persona.{traits, speakingStyle, sourceUseCase, updatedAt}
--   - data.visual.{appearance, bodyType, clothing, distinctiveFeatures,
--                  heightCategory, visualDescriptionPrompt,
--                  visualDescriptionPromptEnglish, sourceUseCase, updatedAt}
-- Identity fields (species, gender, age, role, isProtagonist, description)
-- stay flat. Each pipeline writes only into its own sub-object.
--
-- This migration:
--   1. Lifts each character's flat top-level fields into the matching
--      sub-object under `cnt_entities.data`.
--   2. Lifts the same fields under `cnt_book_entities.overrides`.
--   3. Lifts `cnt_book_entities.variants[i].details` recursively (variants
--      historically only carry visual fields, so persona is rarely set
--      there but we treat it consistently).
--   4. DROPS the old top-level keys after the lift so the JSONB schema
--      matches `characterEntityDataSchema` exactly.
--   5. Tags the lifted data with `sourceUseCase = 'legacy-migration'` so
--      consumers can distinguish migrated-from-legacy from freshly-written
--      Persona/Visual data — and so the Voice-Pipeline can recognise
--      Klasse-B "verseuchte" persona.traits (English visual content
--      pumped into the persona slot during the bug period) by inspecting
--      the source flag if it ever decides to add a heuristic later.
--
-- Critical safety invariants:
--   * `updated_at` is NOT touched. The Voice-Phrase cache
--     (`voice_config.voicePhraseGeneratedFrom[locale]`) keys off
--     `entity.updated_at`, so a global advance would invalidate every
--     Voice-Phrase in the system. There IS a BEFORE-UPDATE trigger
--     `update_cnt_entities_timestamp` that calls `update_updated_at_column()`
--     on every UPDATE — so we MUST suppress trigger execution for the
--     duration of this migration. We use `SET LOCAL session_replication_role
--     = replica` (same pattern as the UUID-remap recipe in LOCAL-DEVELOPMENT.md) which
--     makes Postgres skip user-level triggers but still enforces FK/UNIQUE.
--   * Top-level `passthrough` fields outside the persona/visual/identity
--     bucket (e.g. `_compression`, `legacyId`, Book-Creator-Wizard fields
--     `strengths`, `weaknesses`, `selfImage`, `relationships`, `specialty`)
--     are preserved verbatim.
--   * Migration is idempotent: running it twice is a no-op because the
--     second run finds no top-level traits/appearance/… keys to lift.
--
-- The migration runs as ONE transaction so a partial failure rolls back
-- cleanly. Backup the prod DB before deploying (`npm run db:backup --
-- pre-character-split`).

BEGIN;

-- Suppress the BEFORE-UPDATE trigger on cnt_entities (and any other user-
-- level triggers in the touched tables) so updated_at stays at its current
-- value. SESSION_REPLICATION_ROLE = replica skips triggers EXCEPT internal
-- ones (FK / UNIQUE constraints stay enforced, those are system triggers).
-- LOCAL scope = applies to this transaction only.
SET LOCAL session_replication_role = replica;

-- ---------------------------------------------------------------------------
-- Helper: lift flat keys into persona/visual sub-objects under one JSONB.
-- Returns the rebuilt JSONB. Identity fields stay flat. Existing persona
-- or visual sub-objects are merged with the lifted fields, with the
-- existing sub-object winning (so re-running the migration is idempotent
-- AND existing extract-character-persona writes are preserved if anyone
-- somehow wrote them before this migration runs).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION pg_temp.split_character_data(input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  identity jsonb;
  persona jsonb;
  visual jsonb;
  rest jsonb;
BEGIN
  IF input IS NULL OR jsonb_typeof(input) <> 'object' THEN
    RETURN input;
  END IF;

  -- Identity (flat) — keys we want to keep at the root.
  identity := jsonb_strip_nulls(jsonb_build_object(
    'species', input->'species',
    'gender', input->'gender',
    'age', input->'age',
    'role', input->'role',
    'isProtagonist', input->'isProtagonist',
    'description', input->'description'
  ));

  -- Persona (lift from flat). Existing input.persona wins on conflict.
  persona := jsonb_strip_nulls(jsonb_build_object(
    'traits', input->'traits',
    'speakingStyle', input->'speakingStyle',
    'sourceUseCase', 'legacy-migration',
    'updatedAt', to_jsonb(now()::text)
  ));
  IF input->'persona' IS NOT NULL AND jsonb_typeof(input->'persona') = 'object' THEN
    persona := persona || (input->'persona');
  END IF;
  -- Drop persona entirely if no real keys (only sourceUseCase + updatedAt
  -- means nothing was lifted). We compare against the noise-only shape.
  IF (persona - 'sourceUseCase' - 'updatedAt') = '{}'::jsonb THEN
    persona := NULL;
  END IF;

  -- Visual (lift from flat). Existing input.visual wins on conflict.
  visual := jsonb_strip_nulls(jsonb_build_object(
    'appearance', input->'appearance',
    'bodyType', input->'bodyType',
    'clothing', input->'clothing',
    'distinctiveFeatures', input->'distinctiveFeatures',
    'heightCategory', input->'heightCategory',
    'visualDescriptionPrompt', input->'visualDescriptionPrompt',
    'visualDescriptionPromptEnglish', input->'visualDescriptionPromptEnglish',
    'sourceUseCase', 'legacy-migration',
    'updatedAt', to_jsonb(now()::text)
  ));
  IF input->'visual' IS NOT NULL AND jsonb_typeof(input->'visual') = 'object' THEN
    visual := visual || (input->'visual');
  END IF;
  IF (visual - 'sourceUseCase' - 'updatedAt') = '{}'::jsonb THEN
    visual := NULL;
  END IF;

  -- Rest = everything in input that we did NOT lift and is NOT identity.
  -- Keys to drop from rest: identity keys (already in `identity`), the
  -- lifted persona/visual flat keys, and the existing persona/visual
  -- sub-objects (we built the merged versions above).
  rest := input
    - 'species' - 'gender' - 'age' - 'role' - 'isProtagonist' - 'description'
    - 'traits' - 'speakingStyle'
    - 'appearance' - 'bodyType' - 'clothing' - 'distinctiveFeatures'
    - 'heightCategory' - 'visualDescriptionPrompt' - 'visualDescriptionPromptEnglish'
    - 'persona' - 'visual';

  -- Final shape: rest first (preserves passthrough junk like _compression,
  -- legacyId, Book-Creator-Wizard fields), then identity + sub-objects.
  RETURN rest
    || identity
    || CASE WHEN persona IS NOT NULL THEN jsonb_build_object('persona', persona) ELSE '{}'::jsonb END
    || CASE WHEN visual IS NOT NULL THEN jsonb_build_object('visual', visual) ELSE '{}'::jsonb END;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. cnt_entities.data — character entities only.
-- ---------------------------------------------------------------------------
UPDATE cnt_entities
SET data = pg_temp.split_character_data(data)
WHERE entity_type = 'character'
  AND data IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. cnt_book_entities.overrides — same lift logic, only when overrides set.
-- ---------------------------------------------------------------------------
UPDATE cnt_book_entities
SET overrides = pg_temp.split_character_data(overrides)
WHERE overrides IS NOT NULL
  AND jsonb_typeof(overrides) = 'object';

-- ---------------------------------------------------------------------------
-- 3. cnt_book_entities.variants[].details — array-iterate, lift each.
--
-- variants is a jsonb[] (array of CharacterVariant objects). Each variant
-- has an optional `details` JSONB that we need to lift. We rebuild the
-- whole variants array with the lifted details sub-objects.
-- ---------------------------------------------------------------------------
UPDATE cnt_book_entities
SET variants = (
  SELECT jsonb_agg(
    CASE
      WHEN variant->'details' IS NULL THEN variant
      WHEN jsonb_typeof(variant->'details') <> 'object' THEN variant
      ELSE jsonb_set(
        variant,
        '{details}',
        pg_temp.split_character_data(variant->'details')
      )
    END
    ORDER BY ordinality
  )
  FROM jsonb_array_elements(variants) WITH ORDINALITY AS arr(variant, ordinality)
)
WHERE variants IS NOT NULL
  AND jsonb_typeof(variants) = 'array'
  AND jsonb_array_length(variants) > 0;

COMMIT;
