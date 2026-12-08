-- ============================================================================
-- Migration: sess_whiteboard Column Consolidation (Variante C)
-- Consolidates 28 columns → 10 columns (9 retained + 1 new session_data JSONB)
--
-- Safety:
-- - RLS policies only check user_id (retained column) → no RLS impact
-- - Indexes on user_id, book_id, is_complete → all retained columns
-- - No views/functions reference dropped columns
-- - DB trigger update_sess_whiteboard_timestamp only touches updated_at (retained)
-- ============================================================================

-- 1. Add session_data JSONB column
ALTER TABLE sess_whiteboard ADD COLUMN session_data JSONB DEFAULT '{}' NOT NULL;

-- 2. Migrate existing data into session_data (camelCase keys, consistent with book_data pattern)
UPDATE sess_whiteboard SET session_data = jsonb_build_object(
  'entryStrategy', entry_strategy,
  'conversationHistory', COALESCE(conversation_history, '[]'::jsonb),
  'readinessScore', COALESCE(readiness_score, 0),
  'tagCloud', COALESCE(tag_cloud, '[]'::jsonb),
  'smartOptions', COALESCE(smart_options, '[]'::jsonb),
  'extractedPrompts', extracted_prompts,
  'context', COALESCE(context, '{}'::jsonb),
  'decompositionTags', COALESCE(decomposition_tags, '[]'::jsonb),
  'messagesSinceTopicSwitch', COALESCE(messages_since_topic_switch, 0),
  'navigatedAt', navigated_at,
  'lastNavigatedTo', last_navigated_to
);

-- 3. Drop columns moved into session_data (11 columns)
ALTER TABLE sess_whiteboard
  DROP COLUMN entry_strategy,
  DROP COLUMN conversation_history,
  DROP COLUMN readiness_score,
  DROP COLUMN tag_cloud,
  DROP COLUMN smart_options,
  DROP COLUMN extracted_prompts,
  DROP COLUMN context,
  DROP COLUMN decomposition_tags,
  DROP COLUMN messages_since_topic_switch,
  DROP COLUMN navigated_at,
  DROP COLUMN last_navigated_to;

-- 4. Drop dead/redundant columns (8 columns)
--    - started_at: identical to created_at (both DEFAULT NOW(), never updated separately)
--    - last_saved_at: identical to updated_at (DB trigger sets updated_at on every UPDATE)
--    - selected_model: written at creation, never read
--    - selected_logline: saved but never read/displayed
--    - selected_book_type: redundant with cnt_books.book_data.book.bookType
--    - user_type_detected: never written, never read
--    - user_type_confidence: never written, never read
--    - compressed_conversation: placeholder, never written, excluded from queries
ALTER TABLE sess_whiteboard
  DROP COLUMN started_at,
  DROP COLUMN last_saved_at,
  DROP COLUMN selected_model,
  DROP COLUMN selected_logline,
  DROP COLUMN selected_book_type,
  DROP COLUMN user_type_detected,
  DROP COLUMN user_type_confidence,
  DROP COLUMN compressed_conversation;

-- CHECK constraints on entry_strategy and user_type_detected are automatically dropped
-- when their columns are dropped. No explicit DROP CONSTRAINT needed.
