-- ============================================================================
-- Migration 005: Add generated_content to sess_whiteboard
-- ============================================================================
--
-- Purpose: Cache generated blurb and story preview to avoid regeneration
-- when the conversation hasn't changed.
--
-- Structure of generated_content JSONB:
-- {
--   "blurb": {
--     "data": BlurbData,           -- The generated blurb
--     "generatedAt": "ISO string", -- When it was generated
--     "conversationCount": number  -- Message count at generation time
--   },
--   "storyPreview": {
--     "data": StoryPreviewData,    -- The generated story preview
--     "generatedAt": "ISO string", -- When it was generated
--     "conversationCount": number  -- Message count at generation time
--   }
-- }
--
-- Dirty-check logic:
-- If current conversation_history length == cached conversationCount,
-- use cached data. Otherwise, regenerate.
-- ============================================================================

-- Add the generated_content column
ALTER TABLE public.sess_whiteboard
ADD COLUMN IF NOT EXISTS generated_content JSONB DEFAULT '{}'::JSONB;

-- Add comment for documentation
COMMENT ON COLUMN public.sess_whiteboard.generated_content IS
  'Cached generated content (blurb, storyPreview) with dirty-check metadata';

-- ============================================================================
-- End of Migration 005
-- ============================================================================
