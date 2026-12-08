-- Adventure Sizing Refactor (R-Item adventure-sizing)
--
-- Drops two columns from cnt_adventures that are no longer used:
--   - length_bias: the user-facing "Kurz/Standard/Lang" dropdown is gone.
--                  Adventure size is now picked autonomously by EXTRACT
--                  (hook.naturalSize) and translated into hard build targets
--                  by src/lib/services/adventure/sizing.ts.
--   - difficulty:  the 5-star rating came from estimatedDifficulty (LLM
--                  guess without mechanical meaning) and was never used
--                  to drive any gameplay or UX decision. Dead column.
--
-- Existing adventures in the table keep their `skeleton` JSONB and remain
-- playable; only the two unused metadata columns disappear.

ALTER TABLE public.cnt_adventures DROP COLUMN IF EXISTS length_bias;
ALTER TABLE public.cnt_adventures DROP COLUMN IF EXISTS difficulty;
