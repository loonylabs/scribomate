-- Add public bucket for thumbnail style reference images
-- Used by the Thumbnail Generator to store predefined style references
INSERT INTO storage.buckets (id, name, public)
VALUES ('thumbnail-style-references', 'thumbnail-style-references', true)
ON CONFLICT (id) DO NOTHING;
