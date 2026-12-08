-- R37 — Backfill character entities from legacy whiteboard concept data.
--
-- Before this migration the only place character structure lived for
-- whiteboard-story books was `cnt_books.book_data.book.whiteboardStoryConfig
-- .concept.{mainCharacter, supportingCharacters}`. After R37 the canonical
-- store is `cnt_entities` + `cnt_book_entities`, and every write path
-- (whiteboardStoryPhase, rename-entity, extract-characters) now dual-writes.
-- This migration closes the gap for existing books one time, so we can
-- rely on the entity store without a lazy-migrate fallback in the loader.
--
-- Scope:
--   * Only books with `whiteboardStoryConfig.concept.mainCharacter.name` set
--     AND zero existing character entities linked via cnt_book_entities.
--   * Creates a world (if missing), then the protagonist entity + pivot,
--     then every supporting character entity + pivot.
--   * Story-Spark books (concept at `book_data.concept`, not
--     `book_data.book.whiteboardStoryConfig.concept`) are intentionally
--     EXCLUDED — Story Spark produces entities only on Export-Studio init.
--
-- Idempotency: filter short-circuits any book that already has character
--              entities, so re-running this migration is a no-op.
-- Gender coercion mirrors `coerceGender()` in
--              src/lib/api/schemas/entity.schemas.ts (keep in sync).

DO $$
DECLARE
  book_rec RECORD;
  main_char JSONB;
  sc JSONB;
  resolved_world_id UUID;
  new_entity_id UUID;
  sc_index INT;
  coerced_gender TEXT;
  raw_gender TEXT;
  migrated_books INT := 0;
  created_worlds INT := 0;
  created_entities INT := 0;
BEGIN
  FOR book_rec IN
    SELECT
      b.id,
      b.user_id,
      b.title,
      b.world_id,
      b.book_data->'book'->'whiteboardStoryConfig'->'concept' AS concept
    FROM cnt_books b
    WHERE b.book_data->'book'->'whiteboardStoryConfig'->'concept'->'mainCharacter'->>'name' IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM cnt_book_entities bbe
        JOIN cnt_entities e ON e.id = bbe.entity_id
        WHERE bbe.book_id = b.id AND e.entity_type = 'character'
      )
  LOOP
    main_char := book_rec.concept->'mainCharacter';

    -- 1. Ensure the book has a world.
    IF book_rec.world_id IS NULL THEN
      INSERT INTO cnt_worlds (user_id, name)
      VALUES (
        book_rec.user_id,
        COALESCE(NULLIF(book_rec.concept->>'title', ''), NULLIF(book_rec.title, ''), 'Untitled') || '''s World'
      )
      RETURNING id INTO resolved_world_id;

      UPDATE cnt_books SET world_id = resolved_world_id WHERE id = book_rec.id;
      created_worlds := created_worlds + 1;
    ELSE
      resolved_world_id := book_rec.world_id;
    END IF;

    -- 2. Main character entity + protagonist pivot.
    raw_gender := lower(regexp_replace(COALESCE(main_char->>'gender', ''), '[^a-z]', '', 'g'));
    coerced_gender := CASE
      WHEN raw_gender IN ('male', 'm', 'mnnlich') THEN 'male'
      WHEN raw_gender IN ('female', 'f', 'weiblich') THEN 'female'
      WHEN raw_gender IN ('nonbinary', 'enby') THEN 'nonbinary'
      ELSE 'unknown'
    END;

    INSERT INTO cnt_entities (user_id, world_id, entity_type, name, description, data)
    VALUES (
      book_rec.user_id,
      resolved_world_id,
      'character',
      main_char->>'name',
      NULLIF(main_char->>'description', ''),
      jsonb_strip_nulls(jsonb_build_object(
        'gender', coerced_gender,
        'species', NULLIF(main_char->>'species', ''),
        'appearance', NULLIF(main_char->>'appearance', ''),
        'traits', COALESCE(main_char->'traits', '[]'::jsonb),
        'isProtagonist', true
      ))
    )
    RETURNING id INTO new_entity_id;
    created_entities := created_entities + 1;

    INSERT INTO cnt_book_entities (book_id, entity_id, role, display_order)
    VALUES (book_rec.id, new_entity_id, 'protagonist', 0);

    -- 3. Supporting characters.
    sc_index := 1;
    FOR sc IN
      SELECT value
      FROM jsonb_array_elements(COALESCE(book_rec.concept->'supportingCharacters', '[]'::jsonb))
    LOOP
      -- Skip if no name or collision with an already-inserted entity in this book.
      IF (sc->>'name') IS NULL OR (sc->>'name') = '' THEN
        CONTINUE;
      END IF;
      IF EXISTS (
        SELECT 1
        FROM cnt_book_entities bbe
        JOIN cnt_entities e ON e.id = bbe.entity_id
        WHERE bbe.book_id = book_rec.id
          AND e.entity_type = 'character'
          AND lower(regexp_replace(e.name, '[^[:alnum:]]', '', 'g')) = lower(regexp_replace(sc->>'name', '[^[:alnum:]]', '', 'g'))
      ) THEN
        CONTINUE;
      END IF;

      raw_gender := lower(regexp_replace(COALESCE(sc->>'gender', ''), '[^a-z]', '', 'g'));
      coerced_gender := CASE
        WHEN raw_gender IN ('male', 'm', 'mnnlich') THEN 'male'
        WHEN raw_gender IN ('female', 'f', 'weiblich') THEN 'female'
        WHEN raw_gender IN ('nonbinary', 'enby') THEN 'nonbinary'
        ELSE 'unknown'
      END;

      INSERT INTO cnt_entities (user_id, world_id, entity_type, name, description, data)
      VALUES (
        book_rec.user_id,
        resolved_world_id,
        'character',
        sc->>'name',
        NULLIF(sc->>'role', ''),
        jsonb_strip_nulls(jsonb_build_object(
          'gender', coerced_gender,
          'species', NULLIF(sc->>'species', ''),
          'appearance', NULLIF(sc->>'appearance', ''),
          'role', NULLIF(sc->>'role', '')
        ))
      )
      RETURNING id INTO new_entity_id;
      created_entities := created_entities + 1;

      -- Pivot role stays NULL for supporting chars (sc.role is prose, not a tag).
      INSERT INTO cnt_book_entities (book_id, entity_id, display_order)
      VALUES (book_rec.id, new_entity_id, sc_index);

      sc_index := sc_index + 1;
    END LOOP;

    migrated_books := migrated_books + 1;
  END LOOP;

  RAISE NOTICE 'R37 backfill: migrated % books, created % worlds, created % entities',
    migrated_books, created_worlds, created_entities;
END $$;
