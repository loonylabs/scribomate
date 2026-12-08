-- Drop the `tagCloud` JSONB key from sess_whiteboard.session_data.
--
-- Context: The whiteboard "Kontext"-Tag display (chips below the command input
-- and a TagCloud card in the sidepanel) was rarely used. Removing the feature
-- saves output tokens (LLM no longer asked to produce 5–10 tags per chat turn)
-- and shortens the system prompt.
--
-- Scope: Only the `tagCloud` key. `decompositionTags` is a separate, unrelated
-- feature (user-selected tags during decomposition entry → story seed) and
-- stays untouched.
--
-- Safety: Idempotent — `jsonb - 'key'` returns the input unchanged when the key
-- is absent, so re-running this migration is a no-op.

UPDATE sess_whiteboard
SET session_data = session_data - 'tagCloud'
WHERE session_data ? 'tagCloud';
