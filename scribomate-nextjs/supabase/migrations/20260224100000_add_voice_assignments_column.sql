-- =============================================================================
-- Migration: Add voice_assignments JSONB column to cnt_book_sections
-- =============================================================================
-- Stores per-section multi-voice TTS configuration:
-- {
--   segments: [{ id, startOffset, endOffset, text, modelName, voiceId, colorIndex }],
--   contentHash: string,
--   updatedAt: string (ISO)
-- }
--
-- No index needed — only accessed by primary key (section ID).
-- No RLS change needed — cnt_book_sections already has RLS via book ownership.

ALTER TABLE cnt_book_sections
ADD COLUMN voice_assignments JSONB DEFAULT NULL;

COMMENT ON COLUMN cnt_book_sections.voice_assignments IS
  'Multi-voice TTS assignments: { segments: [...], contentHash: string, updatedAt: string }';
