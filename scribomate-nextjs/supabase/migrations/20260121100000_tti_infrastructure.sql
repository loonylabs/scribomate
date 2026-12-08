-- ============================================================================
-- Migration: TTI Infrastructure - Storage Bucket & Model Config
-- Version: 20260121100000
-- Date: 2026-01-21
--
-- Purpose:
-- 1. Create exp-book-images storage bucket for generated illustrations
-- 2. Add gemini-flash-image model to cfg_models (TTI with character consistency)
--
-- Storage path convention: {user_id}/{book_id}/{filename}.{ext}
-- File limits: 10MB, PNG/JPEG/WebP only
--
-- Related Stories:
-- - TTI Story 1: Infrastructure (this migration)
-- - TTI Story 2: Prompt Generation
-- - TTI Story 3: Protagonist Flow
-- - TTI Story 4: Section Images
-- ============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Create exp-book-images storage bucket
-- Used for: Protagonist reference images, section illustrations
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'exp-book-images',
  'exp-book-images',
  false,  -- Private bucket, access via signed URLs only
  10485760,  -- 10MB limit per file
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- STEP 2: RLS Policies for exp-book-images bucket
-- Note: Upload is done server-side via service_role, so no INSERT policy needed
-- for regular users. We only allow authenticated users to read/delete their own.
-- -----------------------------------------------------------------------------

-- Policy: Users can read their own images
CREATE POLICY "Users can read own book images"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'exp-book-images'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Policy: Users can delete their own images
CREATE POLICY "Users can delete own book images"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'exp-book-images'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- -----------------------------------------------------------------------------
-- STEP 3: Provider constraint already includes 'vertex'
-- TTI uses Vertex AI just like the LLM models (Gemini)
-- No constraint change needed - 'vertex' is already allowed
-- -----------------------------------------------------------------------------

-- -----------------------------------------------------------------------------
-- STEP 4: Insert Gemini Flash Image Model (TTI with Character Consistency)
--
-- Pricing: ~$0.04 per image (estimated)
-- Region: europe-west4 (Netherlands)
-- Special capability: Character consistency via reference images
-- -----------------------------------------------------------------------------

INSERT INTO cfg_models (
  model_name,
  model_family,
  provider,
  model_type,
  description,
  quality_score,
  speed_score,
  cost_score,
  active,
  capabilities,
  properties
) VALUES (
  'gemini-2.5-flash-image',
  'gemini-2.5-flash-image',
  'vertex',
  't2image',  -- Text-to-Image (matches chk_model_type constraint)
  'Gemini 2.5 Flash Image via Vertex AI (EU) - Text-to-image with character consistency support. Ideal for children''s books with consistent protagonists.',
  9,   -- High quality
  8,   -- Fast generation
  7,   -- Affordable pricing
  true,
  '{
    "textToImage": true,
    "characterConsistency": true,
    "imageEditing": false,
    "maxImagesPerRequest": 4,
    "supportedAspectRatios": ["1:1", "16:9", "9:16", "4:3", "3:4"],
    "region": "europe-west4",
    "pricing": {
      "perImage": 0.04,
      "currency": "USD"
    }
  }'::jsonb,
  '{
    "badges": ["creative", "consistent"],
    "displayName": "Gemini Flash Image",
    "tier": "standard",
    "useCase": "children-books"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  description = EXCLUDED.description,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  active = EXCLUDED.active,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- Verification Query (uncomment to test locally)
-- -----------------------------------------------------------------------------

-- SELECT id, name, public, file_size_limit, allowed_mime_types
-- FROM storage.buckets WHERE id = 'exp-book-images';

-- SELECT model_name, provider, model_type, active,
--        capabilities->'characterConsistency' as char_consistency,
--        properties->'displayName' as display_name
-- FROM cfg_models WHERE model_type = 'tti';
