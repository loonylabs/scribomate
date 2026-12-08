-- Backfill NULL module values in bill_usage_logs
-- These entries were created before module tracking was introduced on 2026-03-23.
-- Maps endpoint patterns to the correct module based on current code assignments.

-- Export Studio: All image generation (section images, character images, cover, illustration pipeline)
UPDATE bill_usage_logs SET module = 'Export Studio'
WHERE module IS NULL AND (
  endpoint LIKE '%section-image%'
  OR endpoint LIKE '%character-image%'
  OR endpoint LIKE '%illustration%'
  OR endpoint LIKE '%agent/illustration%'
  OR endpoint LIKE '%agent/character-image%'
  OR endpoint LIKE '%video-director%'
);

-- Whiteboard: Whiteboard story agent + legacy whiteboard-chat
UPDATE bill_usage_logs SET module = 'Whiteboard'
WHERE module IS NULL AND (
  endpoint LIKE '%whiteboard-story%'
  OR endpoint LIKE '%whiteboard-chat%'
  OR endpoint LIKE '%generate-whiteboard-story%'
);

-- Section Creator: Section audio (TTS) + agent timeline phase
UPDATE bill_usage_logs SET module = 'Section Creator'
WHERE module IS NULL AND (
  endpoint LIKE '%section-audio%'
  OR endpoint LIKE '%agent/timeline-phase%'
);

-- System: Thumbnail generation
UPDATE bill_usage_logs SET module = 'System'
WHERE module IS NULL AND endpoint LIKE '%thumbnail%';

-- Book Creator: SEO + title generation (non-image)
UPDATE bill_usage_logs SET module = 'Book Creator'
WHERE module IS NULL AND (
  endpoint LIKE '%generate-book-seo%'
  OR endpoint LIKE '%generate-title%'
);

-- Catch-all: Any remaining NULL entries → 'Other'
UPDATE bill_usage_logs SET module = 'Other'
WHERE module IS NULL;

-- Fix: Image generation was previously tagged as 'Section Creator' or 'Book Creator'
-- but belongs to 'Export Studio' (the UI where images are generated).
UPDATE bill_usage_logs SET module = 'Export Studio'
WHERE operation_type = 'image_gen' AND module IN ('Section Creator', 'Book Creator');
