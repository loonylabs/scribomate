-- ============================================================================
-- Migration: Add section-image-masking to sys_jobs_export check constraint
-- Version: 20260325070000
-- Date: 2026-03-25
--
-- Purpose:
-- The masking/inpainting export job uses export_type = 'section-image-masking'.
-- This value was missing from the sys_jobs_export_export_type_check constraint.
-- Related: feat/tti-masking-integration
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
