-- Add audio-asset-sfx and audio-asset-music export types for TTA middleware integration.
-- These represent admin-managed audio assets (AI-generated or manually uploaded)
-- that are available to ALL authenticated users in the timeline editor.
--
-- Key design:
-- - book_id = NULL (global assets, not book-specific)
-- - user_id = admin who created the asset
-- - metadata JSONB stores: displayName, category, source, prompt, provider, model, duration, tags
-- - Files stored in existing 'sound-effects' and 'background-music' buckets

-- 1. Expand the export_type CHECK constraint
ALTER TABLE sys_jobs_export DROP CONSTRAINT sys_jobs_export_export_type_check;

ALTER TABLE sys_jobs_export ADD CONSTRAINT sys_jobs_export_export_type_check
  CHECK (export_type = ANY (ARRAY[
    'pdf'::text,
    'epub'::text,
    'section-audio'::text,
    'book-audio'::text,
    'section-image'::text,
    'section-image-variant'::text,
    'character-image'::text,
    'character-image-variant'::text,
    'moment-video'::text,
    'story-video'::text,
    'thumbnail'::text,
    'karaoke-timestamps'::text,
    'section-translation'::text,
    'translated-section-audio'::text,
    'user-video'::text,
    'agent-book-creation'::text,
    'agent-book-pipeline'::text,
    'agent-export-studio-pipeline'::text,
    'agent-timeline-pipeline'::text,
    'voice-timeline'::text,
    'audio-asset-sfx'::text,
    'audio-asset-music'::text
  ]));

-- 2. RLS policy: all authenticated users can read COMPLETED audio assets
-- This enables the timeline picker modals to list shared audio assets.
CREATE POLICY sys_jobs_export_select_audio_assets
  ON sys_jobs_export
  FOR SELECT
  TO authenticated
  USING (
    export_type IN ('audio-asset-sfx', 'audio-asset-music')
    AND status = 'COMPLETED'
  );

-- 3. Index for efficient audio asset queries (used by picker modal listing)
CREATE INDEX idx_sys_jobs_export_audio_assets
  ON sys_jobs_export (export_type, status)
  WHERE export_type IN ('audio-asset-sfx', 'audio-asset-music')
    AND status = 'COMPLETED';
