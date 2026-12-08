-- ============================================================================
-- Mira Cards housekeeping — drop dead Story-Spark table + remove unused
-- `family` card from the rarity pool.
--
-- Context (2026-05-26):
--   1) Story Spark was retired earlier in this session. The previous cleanup
--      migration (20260511150000_story_spark_cleanup.sql) removed the runtime
--      tables but missed `cfg_story_spark` — a tags-config table that was
--      only ever read by the Story-Spark wizard which no longer exists.
--      Only TypeScript-generated `database.types.ts` still references it.
--   2) The Mira `family` card (archetype = special) was conceptual scaffolding
--      for a "household-into-the-story" feature that never shipped. The card
--      had no persona, no pitch consumed it, the builder couldn't pick it,
--      and no story-gen logic was wired up. Removing it now while only test
--      users exist; the V2 "personal household" feature, if it ever ships,
--      will be a new schema-aware feature, not a continuation of this stub.
--
-- Non-destructive caveat: Daily-pack RPC will no longer be able to roll the
-- family card. Test users whose decks currently hold it (very few) will see
-- the card vanish on next state refresh. No data loss beyond that.
-- ============================================================================

-- 1. Drop the dead Story-Spark tags table.
DROP TABLE IF EXISTS public.cfg_story_spark;

-- 2. Remove the family card from the rarity pool. The matching cards.json
--    entry and card-scenes.json entry are removed in the same commit.
DELETE FROM public.cfg_mira_card_rarities WHERE card_id = 'family';
