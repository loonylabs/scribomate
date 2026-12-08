-- ============================================================================
-- Migration: Add thumbnail-compose to sys_jobs_export check constraint
-- Version: 20260402120000
-- Date: 2026-04-02
--
-- Purpose:
-- The thumbnail compose feature allows users to create thumbnails from
-- existing book images with overlay presets, rendered client-side and
-- uploaded via the export job pipeline.
-- Related: feature/thumbnail-compose-mode
-- ============================================================================

ALTER TABLE sys_jobs_export
  DROP CONSTRAINT sys_jobs_export_export_type_check;

ALTER TABLE sys_jobs_export
  ADD CONSTRAINT sys_jobs_export_export_type_check CHECK (
    export_type = ANY (ARRAY[
      'pdf',
      'epub',
      'section-audio',
      'book-audio',
      'section-image',
      'section-image-variant',
      'section-image-masking',
      'character-image',
      'character-image-variant',
      'moment-video',
      'story-video',
      'thumbnail',
      'thumbnail-compose',
      'karaoke-timestamps',
      'section-translation',
      'translated-section-audio',
      'user-video',
      'agent-book-creation',
      'agent-book-pipeline',
      'agent-export-studio-pipeline',
      'agent-timeline-pipeline',
      'voice-timeline',
      'audio-asset-sfx',
      'audio-asset-music'
    ])
  );
