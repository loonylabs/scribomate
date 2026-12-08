-- Backfill `naturalSize: 'standard'` on adventure hooks that lack the field.
--
-- Context (2026-05-15): the build pipeline (`AdventureBuildPipelineOrchestrator`)
-- now coalesces `hook.naturalSize ?? 'standard'` defensively, but raw JSONB
-- inserts into `cnt_books.book_data.adventures.hooks[*]` (chiefly from old
-- extract runs and live-LLM test fixtures) had been producing hooks without
-- the field. Without the field, `deriveTargets(undefined, …)` previously
-- produced NaN targets and the build prompts rendered "NaN chain-Hotspots",
-- causing the LLM to drastically under-build adventures.
--
-- This migration normalises the historical data so the orchestrator's
-- fallback only fires for genuinely new bugs (and the WARN log surfaces
-- them). It is idempotent: the `EXISTS`-guard skips rows that already have
-- `naturalSize` set on every hook.

UPDATE cnt_books
SET book_data = jsonb_set(
  book_data,
  '{adventures,hooks}',
  (
    SELECT jsonb_agg(
      CASE
        WHEN (hook ? 'naturalSize') AND (hook->>'naturalSize') IS NOT NULL
          THEN hook
        ELSE jsonb_set(hook, '{naturalSize}', '"standard"'::jsonb)
      END
    )
    FROM jsonb_array_elements(book_data->'adventures'->'hooks') AS hook
  )
)
WHERE book_data ? 'adventures'
  AND book_data->'adventures' ? 'hooks'
  AND jsonb_typeof(book_data->'adventures'->'hooks') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(book_data->'adventures'->'hooks') AS hook
    WHERE NOT (hook ? 'naturalSize') OR (hook->>'naturalSize') IS NULL
  );
