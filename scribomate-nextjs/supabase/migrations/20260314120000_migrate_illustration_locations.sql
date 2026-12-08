-- Migrate book_data.illustration to use central locations store.
-- Extracts unique SceneLocation objects from all moments into illustration.locations,
-- replaces sceneLocation embedded objects with sceneLocationId string references.
-- Preserves persistentElements by keeping the location copy with the most elements.
DO $$
DECLARE
  book_rec RECORD;
  illustration jsonb;
  sections jsonb;
  sec_key text;
  sec_data jsonb;
  moments jsonb;
  mom jsonb;
  loc jsonb;
  loc_id text;
  locations jsonb;
  updated_moments jsonb;
  updated_mom jsonb;
  updated_sections jsonb;
  updated_illustration jsonb;
BEGIN
  FOR book_rec IN
    SELECT id, book_data
    FROM cnt_books
    WHERE book_data -> 'illustration' IS NOT NULL
  LOOP
    illustration := book_rec.book_data -> 'illustration';
    sections     := illustration -> 'sections';
    locations    := '{}' :: jsonb;

    -- ── Pass 1: collect unique locations, keep copy with most persistentElements ──
    IF sections IS NOT NULL AND jsonb_typeof(sections) = 'object' THEN
      FOR sec_key IN SELECT key FROM jsonb_each(sections) AS t(key, value) LOOP
        sec_data := sections -> sec_key;
        moments  := sec_data -> 'moments';
        IF moments IS NOT NULL AND jsonb_typeof(moments) = 'array' THEN
          FOR i IN 0 .. jsonb_array_length(moments) - 1 LOOP
            mom := moments -> i;
            loc := mom -> 'sceneLocation';
            IF loc IS NOT NULL THEN
              loc_id := loc ->> 'id';
              IF loc_id IS NOT NULL THEN
                IF NOT (locations ? loc_id) OR
                   jsonb_array_length(COALESCE(loc -> 'persistentElements', '[]' :: jsonb)) >
                   jsonb_array_length(COALESCE(locations -> loc_id -> 'persistentElements', '[]' :: jsonb))
                THEN
                  locations := jsonb_set(locations, ARRAY[loc_id], loc);
                END IF;
              END IF;
            END IF;
          END LOOP;
        END IF;
      END LOOP;
    END IF;

    -- ── Pass 2: replace sceneLocation with sceneLocationId in all moments ──
    updated_sections := COALESCE(sections, '{}' :: jsonb);
    IF sections IS NOT NULL AND jsonb_typeof(sections) = 'object' THEN
      FOR sec_key IN SELECT key FROM jsonb_each(sections) AS t(key, value) LOOP
        sec_data       := sections -> sec_key;
        moments        := sec_data -> 'moments';
        updated_moments := '[]' :: jsonb;
        IF moments IS NOT NULL AND jsonb_typeof(moments) = 'array' THEN
          FOR i IN 0 .. jsonb_array_length(moments) - 1 LOOP
            mom := moments -> i;
            loc := mom -> 'sceneLocation';
            IF loc IS NOT NULL AND (loc ->> 'id') IS NOT NULL THEN
              updated_mom := (mom - 'sceneLocation')
                || jsonb_build_object('sceneLocationId', loc ->> 'id');
            ELSE
              updated_mom := mom - 'sceneLocation'; -- strip even if no id
            END IF;
            updated_moments := updated_moments || jsonb_build_array(updated_mom);
          END LOOP;
          updated_sections := jsonb_set(
            updated_sections,
            ARRAY[sec_key, 'moments'],
            updated_moments
          );
        END IF;
      END LOOP;
    END IF;

    -- ── Write back ──
    updated_illustration := (illustration - 'sections')
      || jsonb_build_object('sections', updated_sections)
      || jsonb_build_object('locations', locations);

    UPDATE cnt_books
    SET book_data = jsonb_set(book_rec.book_data, '{illustration}', updated_illustration)
    WHERE id = book_rec.id;

  END LOOP;
END $$;
