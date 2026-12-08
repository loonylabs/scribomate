-- RPC: set_book_seo_bucket
--
-- Atomically write a single platform bucket (youtube/tiktok/instagram) into
-- `cnt_books.book_data.book.seo.<bucket>` while preserving the other buckets.
--
-- Why: the per-platform Generate routes run concurrently (the "Generate all"
-- button fires three jobs in parallel). The previous Read-Merge-Write pattern
-- in the route's `domainPersistence` callback was not atomic — concurrent
-- writes could overwrite each other's bucket. This RPC takes a row-lock
-- (SELECT ... FOR UPDATE) and merges the bucket into the existing seo
-- container, so callers can fire-and-forget without losing siblings.

CREATE OR REPLACE FUNCTION public.set_book_seo_bucket(
  p_book_id uuid,
  p_user_id uuid,
  p_bucket text,
  p_value jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_data jsonb;
  v_book jsonb;
  v_seo jsonb;
BEGIN
  IF p_bucket NOT IN ('youtube', 'tiktok', 'instagram') THEN
    RAISE EXCEPTION 'Invalid SEO bucket: %', p_bucket;
  END IF;

  -- Lock the row so concurrent calls serialize.
  SELECT COALESCE(book_data, '{}'::jsonb)
  INTO v_data
  FROM cnt_books
  WHERE id = p_book_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book % not found for user %', p_book_id, p_user_id;
  END IF;

  v_book := COALESCE(v_data->'book', '{}'::jsonb);
  v_seo := COALESCE(v_book->'seo', '{}'::jsonb);

  -- Merge the new bucket into the seo container, then back into book/book_data.
  v_seo := v_seo || jsonb_build_object(p_bucket, p_value);
  v_book := v_book || jsonb_build_object('seo', v_seo);
  v_data := v_data || jsonb_build_object('book', v_book);

  UPDATE cnt_books
  SET
    book_data = v_data,
    version = COALESCE(version, 0) + 1,
    last_modified_at = NOW()
  WHERE id = p_book_id AND user_id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_book_seo_bucket(uuid, uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_book_seo_bucket(uuid, uuid, text, jsonb) TO service_role;

COMMENT ON FUNCTION public.set_book_seo_bucket IS
  'Atomically write a single platform bucket (youtube/tiktok/instagram) into cnt_books.book_data.book.seo, preserving siblings. Used by /api/ai/seo/book/{generate,tiktok,instagram}/initiate domainPersistence.';
