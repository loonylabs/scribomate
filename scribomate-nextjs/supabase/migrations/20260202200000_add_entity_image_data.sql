-- Migration: Add image_data JSONB to cnt_entities
-- Date: 2026-02-02
-- Story: BS03 - World Editor Character Thumbnails + Shared Character Images
-- Description: Adds image_data column to cnt_entities for storing shared
--   character reference images across all series episodes/books.
--   Structure: { images: [...], activeImageIndex: number }

-- ============================================================================
-- Add image_data JSONB column to cnt_entities
-- ============================================================================

ALTER TABLE public.cnt_entities
  ADD COLUMN IF NOT EXISTS image_data JSONB DEFAULT NULL;

COMMENT ON COLUMN public.cnt_entities.image_data IS
'Stores character reference images shared across all books/episodes in a series. Structure: { images: [{ storagePath, imageUrl, prompt, optimizedPrompt, generatedAt }], activeImageIndex: number }. NULL for entities without images.';
