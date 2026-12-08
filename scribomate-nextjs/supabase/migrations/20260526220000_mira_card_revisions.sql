-- ============================================================================
-- Mira Cards — visual revisions: princess split + crack-removals
--
-- After reviewing the freshly generated card art, two batches of edits:
--
--   1. Princess split: the prior `hero-princess` (Selma) was art-directed as
--      a barefoot village girl on a crooked bridge — visually unambiguous as
--      countryside, not royalty. Rather than reroll the image (which was
--      genuinely lovely as a village girl), we relabel: card_id renamed to
--      `hero-village-girl` with adjusted persona, and a NEW `hero-princess`
--      card is introduced (Isalin) with a properly regal gown + tiara.
--
--   2. Several "magic-artifact" objects were art-directed with hairline glass
--      cracks (compass / spectacles / telescope) as flavour detail. In play
--      the cracks read as "this thing is broken" rather than "wabi-sabi
--      character" — defeating the artifact framing. Image prompts now
--      explicitly state intact glass; bios in cards.json updated to remove
--      crack references and replace with neutral character-detail copy.
--      No DB change needed for that — only image regeneration + cards.json.
--
-- After this migration regenerate types via `npm run db:gen-types`.
-- ============================================================================

-- 1. Rename hero-princess (Selma) → hero-village-girl, demote to common.
--    The image stays (it visually IS a village girl).
UPDATE public.cfg_mira_card_rarities
   SET card_id = 'hero-village-girl',
       rarity  = 'common'
 WHERE card_id = 'hero-princess';

UPDATE public.user_mira_cards
   SET card_id = 'hero-village-girl'
 WHERE card_id = 'hero-princess';

-- 2. Insert NEW hero-princess (Isalin) at magic rarity.
INSERT INTO public.cfg_mira_card_rarities (card_id, rarity) VALUES
  ('hero-princess', 'magic')
ON CONFLICT (card_id) DO NOTHING;
