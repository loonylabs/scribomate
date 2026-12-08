-- R40: Split "outfits" into (variant-definition, variant-render)
--
-- BEFORE (R39 state):
--   book_data.illustration.characters[i] = {
--     id, entityId, source,
--     outfits: [{ id, name, details?, visualDescription?, image?, optimizedPrompt?, detailsReviewed? }],
--     activeOutfitId?,
--     (legacy top-level) image?, visualDescription?, optimizedPrompt?
--   }
--
-- AFTER (R40 state):
--   cnt_book_entities.variants = [{ id, name, details?, visualDescriptionPrompt?, visualDescriptionPromptEnglish? }]
--     (canonical variant definitions, book-scope, non-standard only —
--      "standard" outfit becomes the defaultRender, not a variant row)
--   book_data.illustration.characters[i] = {
--     id, entityId, source,
--     defaultRender?: { image?, visualDescription?, optimizedPrompt?, ... },
--     activeVariantId?: string,
--     variantRenders?: Record<variantId, VariantRender>
--   }
--
-- Why: outfit conflated canonical variant data (name, details) with
-- rendering artefacts (image, cached TTI prompt, detailsReviewed flag).
-- Splitting them lets R41 promote variant definitions to world-global
-- (`cnt_entities.data.variants`) without dragging book-specific images
-- along. See 02_REFACTORING_LIST.md (internal wiki, not published) section R40.
--
-- This migration is destructive on `book_data.illustration.characters[]`
-- shape — legacy fields (`outfits`, `activeOutfitId`, top-level `image`/
-- `visualDescription`/`optimizedPrompt`/`name`/`gender`/`species`/
-- `details`/`description`/`visualDescriptionEnglish`) are removed.
-- Rollback path: PITR restore.

BEGIN;

-- ============================================================
-- STEP 1: Add the `variants` JSONB column to cnt_book_entities.
-- ============================================================

ALTER TABLE cnt_book_entities
  ADD COLUMN IF NOT EXISTS variants jsonb NOT NULL DEFAULT '[]';

COMMENT ON COLUMN cnt_book_entities.variants IS
  'R40: book-scoped character-variant definitions. Array of
   { id, name, details?, visualDescriptionPrompt?, visualDescriptionPromptEnglish?, voiceOverride? }.
   Rendering artefacts live separately on
   book_data.illustration.characters[i].variantRenders[variantId].';

-- ============================================================
-- STEP 2: Backfill function — split outfits[] per character per book.
--
-- For each cnt_books row:
--   Iterate illustration.characters[i]:
--     a) "standard" outfit (if any) → character.defaultRender (image + prompts)
--     b) Non-standard outfits → cnt_book_entities.variants[] (definition)
--                              + character.variantRenders[id] (artefacts)
--     c) activeOutfitId → activeVariantId (undefined if was 'standard')
--     d) Drop legacy top-level fields
-- ============================================================

CREATE OR REPLACE FUNCTION pg_temp.r40_migrate_one_book(p_book_id uuid)
RETURNS void AS $$
DECLARE
  v_book_data         jsonb;
  v_characters        jsonb;
  v_new_characters    jsonb := '[]'::jsonb;
  v_character         jsonb;
  v_entity_id         text;
  v_outfits           jsonb;
  v_outfit            jsonb;
  v_standard_outfit   jsonb := NULL;
  v_default_render    jsonb := NULL;
  v_variant_renders   jsonb := '{}'::jsonb;
  v_pivot_variants    jsonb := '[]'::jsonb;
  v_active_outfit_id  text;
  v_active_variant_id text;
  v_new_character     jsonb;
  v_outfit_id         text;
BEGIN
  SELECT book_data INTO v_book_data FROM cnt_books WHERE id = p_book_id;
  IF v_book_data IS NULL THEN RETURN; END IF;

  v_characters := COALESCE(v_book_data->'illustration'->'characters', '[]'::jsonb);

  IF jsonb_array_length(v_characters) = 0 THEN RETURN; END IF;

  FOR v_character IN SELECT * FROM jsonb_array_elements(v_characters) LOOP
    v_entity_id := v_character->>'entityId';
    v_outfits := COALESCE(v_character->'outfits', '[]'::jsonb);
    v_active_outfit_id := v_character->>'activeOutfitId';
    v_standard_outfit := NULL;
    v_default_render := NULL;
    v_variant_renders := '{}'::jsonb;
    v_pivot_variants := '[]'::jsonb;
    v_active_variant_id := NULL;

    -- Pass 1: find the "standard" outfit (id = 'standard' or first if none).
    FOR v_outfit IN SELECT * FROM jsonb_array_elements(v_outfits) LOOP
      IF (v_outfit->>'id') = 'standard' THEN
        v_standard_outfit := v_outfit;
      END IF;
    END LOOP;

    -- Fallback: if no 'standard' id exists but outfits[] is non-empty and
    -- activeOutfitId was unset, promote the first outfit's render to default.
    IF v_standard_outfit IS NULL AND jsonb_array_length(v_outfits) > 0
       AND v_active_outfit_id IS NULL THEN
      v_standard_outfit := v_outfits->0;
    END IF;

    -- Build defaultRender from standard outfit, preferring its own fields
    -- over the legacy top-level mirrors.
    IF v_standard_outfit IS NOT NULL THEN
      v_default_render := jsonb_strip_nulls(jsonb_build_object(
        'image',
          COALESCE(v_standard_outfit->'image', v_character->'image'),
        'visualDescription',
          COALESCE(v_standard_outfit->>'visualDescription', v_character->>'visualDescription'),
        'visualDescriptionEnglish',
          COALESCE(v_standard_outfit->>'visualDescriptionEnglish', v_character->>'visualDescriptionEnglish'),
        'optimizedPrompt',
          COALESCE(v_standard_outfit->>'optimizedPrompt', v_character->>'optimizedPrompt'),
        'referenceImagePath',
          v_standard_outfit->>'referenceImagePath'
      ));
      -- If the object is effectively empty after strip_nulls, keep undefined.
      IF v_default_render = '{}'::jsonb THEN
        v_default_render := NULL;
      END IF;
    ELSIF (v_character->'image' IS NOT NULL)
       OR (v_character->>'visualDescription' IS NOT NULL)
       OR (v_character->>'optimizedPrompt' IS NOT NULL) THEN
      -- No outfits at all but legacy top-level render data exists.
      v_default_render := jsonb_strip_nulls(jsonb_build_object(
        'image',                    v_character->'image',
        'visualDescription',        v_character->>'visualDescription',
        'visualDescriptionEnglish', v_character->>'visualDescriptionEnglish',
        'optimizedPrompt',          v_character->>'optimizedPrompt'
      ));
      IF v_default_render = '{}'::jsonb THEN
        v_default_render := NULL;
      END IF;
    END IF;

    -- Pass 2: non-standard outfits → pivot.variants + variantRenders.
    FOR v_outfit IN SELECT * FROM jsonb_array_elements(v_outfits) LOOP
      IF (v_outfit->>'id') = 'standard' THEN
        CONTINUE;
      END IF;

      v_outfit_id := v_outfit->>'id';

      -- Append variant-definition to pivot list.
      v_pivot_variants := v_pivot_variants || jsonb_build_array(
        jsonb_strip_nulls(jsonb_build_object(
          'id',                            v_outfit_id,
          'name',                          v_outfit->>'name',
          'details',                       v_outfit->'details',
          'visualDescriptionPrompt',       v_outfit->>'visualDescription',
          'visualDescriptionPromptEnglish',v_outfit->>'visualDescriptionEnglish'
        ))
      );

      -- Store render artefacts under variantRenders[id].
      v_variant_renders := v_variant_renders || jsonb_build_object(
        v_outfit_id,
        jsonb_strip_nulls(jsonb_build_object(
          'image',                    v_outfit->'image',
          'optimizedPrompt',          v_outfit->>'optimizedPrompt',
          'visualDescription',        v_outfit->>'visualDescription',
          'visualDescriptionEnglish', v_outfit->>'visualDescriptionEnglish',
          'detailsReviewed',          v_outfit->'detailsReviewed',
          'referenceImagePath',       v_outfit->>'referenceImagePath'
        ))
      );
    END LOOP;

    -- activeOutfitId → activeVariantId (only if it pointed to a non-standard outfit).
    IF v_active_outfit_id IS NOT NULL AND v_active_outfit_id <> 'standard' THEN
      v_active_variant_id := v_active_outfit_id;
    END IF;

    -- Persist pivot variants (only if we have an entityId and any non-standard variants).
    IF v_entity_id IS NOT NULL AND jsonb_array_length(v_pivot_variants) > 0 THEN
      UPDATE cnt_book_entities
         SET variants = v_pivot_variants
       WHERE book_id = p_book_id
         AND entity_id = v_entity_id::uuid;
    END IF;

    -- Rebuild the character entry — strip legacy, keep only the new shape.
    v_new_character := jsonb_build_object(
      'id',       v_character->>'id',
      'entityId', v_entity_id,
      'source',   v_character->>'source'
    );
    IF v_default_render IS NOT NULL THEN
      v_new_character := v_new_character || jsonb_build_object('defaultRender', v_default_render);
    END IF;
    IF v_active_variant_id IS NOT NULL THEN
      v_new_character := v_new_character || jsonb_build_object('activeVariantId', v_active_variant_id);
    END IF;
    IF v_variant_renders <> '{}'::jsonb THEN
      v_new_character := v_new_character || jsonb_build_object('variantRenders', v_variant_renders);
    END IF;

    v_new_characters := v_new_characters || jsonb_build_array(v_new_character);
  END LOOP;

  -- Write back the rebuilt characters array.
  UPDATE cnt_books
     SET book_data = jsonb_set(book_data, '{illustration,characters}', v_new_characters)
   WHERE id = p_book_id;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- STEP 3: Run the migration for every book that has characters.
-- ============================================================

DO $$
DECLARE
  v_book_id uuid;
  v_total   int := 0;
BEGIN
  FOR v_book_id IN
    SELECT id FROM cnt_books
    WHERE jsonb_array_length(
            COALESCE(book_data->'illustration'->'characters', '[]'::jsonb)
          ) > 0
  LOOP
    PERFORM pg_temp.r40_migrate_one_book(v_book_id);
    v_total := v_total + 1;
  END LOOP;
  RAISE NOTICE 'R40 migration applied to % books', v_total;
END $$;

-- ============================================================
-- STEP 4: Verify — no legacy fields should remain on any overlay.
-- ============================================================

DO $$
DECLARE
  v_residual_outfits         int;
  v_residual_active_outfit   int;
  v_residual_top_level_image int;
  v_residual_top_level_vd    int;
  v_residual_top_level_name  int;
BEGIN
  SELECT COUNT(*) INTO v_residual_outfits
    FROM cnt_books b
    CROSS JOIN LATERAL jsonb_array_elements(
      COALESCE(b.book_data->'illustration'->'characters', '[]'::jsonb)
    ) c
   WHERE c ? 'outfits';

  SELECT COUNT(*) INTO v_residual_active_outfit
    FROM cnt_books b
    CROSS JOIN LATERAL jsonb_array_elements(
      COALESCE(b.book_data->'illustration'->'characters', '[]'::jsonb)
    ) c
   WHERE c ? 'activeOutfitId';

  SELECT COUNT(*) INTO v_residual_top_level_image
    FROM cnt_books b
    CROSS JOIN LATERAL jsonb_array_elements(
      COALESCE(b.book_data->'illustration'->'characters', '[]'::jsonb)
    ) c
   WHERE c ? 'image';

  SELECT COUNT(*) INTO v_residual_top_level_vd
    FROM cnt_books b
    CROSS JOIN LATERAL jsonb_array_elements(
      COALESCE(b.book_data->'illustration'->'characters', '[]'::jsonb)
    ) c
   WHERE c ? 'visualDescription';

  SELECT COUNT(*) INTO v_residual_top_level_name
    FROM cnt_books b
    CROSS JOIN LATERAL jsonb_array_elements(
      COALESCE(b.book_data->'illustration'->'characters', '[]'::jsonb)
    ) c
   WHERE c ? 'name' OR c ? 'gender' OR c ? 'species' OR c ? 'details';

  RAISE NOTICE 'R40 post-verify: outfits=% activeOutfitId=% top-level image=% visualDescription=% identity-fields=%',
    v_residual_outfits, v_residual_active_outfit,
    v_residual_top_level_image, v_residual_top_level_vd, v_residual_top_level_name;

  IF v_residual_outfits > 0
     OR v_residual_active_outfit > 0
     OR v_residual_top_level_image > 0
     OR v_residual_top_level_vd > 0
     OR v_residual_top_level_name > 0 THEN
    RAISE EXCEPTION 'R40 migration incomplete — residual legacy fields remain on illustration.characters[]';
  END IF;
END $$;

COMMIT;
