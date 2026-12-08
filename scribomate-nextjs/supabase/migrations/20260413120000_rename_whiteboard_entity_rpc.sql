-- RPC for atomic whiteboard entity rename.
-- Updates cnt_books (title + book_data) and multiple cnt_book_sections rows
-- inside a single transaction so partial failures cannot leave inconsistent state.
--
-- Used by PATCH /api/whiteboard/books/[bookId]/rename-entity.

CREATE OR REPLACE FUNCTION public.rename_whiteboard_entity(
  p_book_id UUID,
  p_user_id UUID,
  p_new_title TEXT,
  p_new_book_data JSONB,
  p_section_updates JSONB  -- array of { id, name, description, selected_draft }
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_section JSONB;
  v_section_id UUID;
  v_owned_book_id UUID;
BEGIN
  -- Ownership check
  SELECT id INTO v_owned_book_id
  FROM cnt_books
  WHERE id = p_book_id AND user_id = p_user_id;

  IF v_owned_book_id IS NULL THEN
    RAISE EXCEPTION 'Access denied: book does not belong to user';
  END IF;

  -- Update book (title + book_data JSONB)
  UPDATE cnt_books
  SET
    title = p_new_title,
    book_data = p_new_book_data,
    updated_at = NOW()
  WHERE id = p_book_id;

  -- Update each section. Sections must belong to the same book.
  IF p_section_updates IS NOT NULL AND jsonb_typeof(p_section_updates) = 'array' THEN
    FOR v_section IN SELECT * FROM jsonb_array_elements(p_section_updates)
    LOOP
      v_section_id := (v_section->>'id')::UUID;

      UPDATE cnt_book_sections
      SET
        name           = COALESCE(v_section->>'name', name),
        description    = COALESCE(v_section->>'description', description),
        selected_draft = COALESCE(v_section->'selected_draft', selected_draft),
        updated_at     = NOW()
      WHERE id = v_section_id
        AND book_id = p_book_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Section % not found or does not belong to book %', v_section_id, p_book_id;
      END IF;
    END LOOP;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rename_whiteboard_entity(UUID, UUID, TEXT, JSONB, JSONB) TO authenticated;
