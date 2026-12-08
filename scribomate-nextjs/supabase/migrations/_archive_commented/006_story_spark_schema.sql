-- ============================================
-- Story Spark Schema Migration
-- Created: 2025-12-28
-- Description: Tables for Story Spark quick story generation feature
-- ============================================

-- ============================================
-- Story Spark Tags Table (Config Domain)
-- Stores selectable tags for quick story generation
-- ============================================

CREATE TABLE IF NOT EXISTS cfg_story_spark_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category VARCHAR(50) NOT NULL CHECK (category IN ('hero', 'setting', 'mood', 'genre')),
  key VARCHAR(50) NOT NULL,
  label_de VARCHAR(100) NOT NULL,
  label_en VARCHAR(100) NOT NULL,
  emoji VARCHAR(10),
  sort_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  UNIQUE(category, key)
);

-- Index for active tags by category
CREATE INDEX IF NOT EXISTS idx_cfg_story_spark_tags_active
  ON cfg_story_spark_tags(category, sort_order)
  WHERE is_active = true;

-- Seed initial data: Diverse for ALL personas (not just children's books!)
INSERT INTO cfg_story_spark_tags (category, key, label_de, label_en, emoji, sort_order) VALUES
-- Heroes (diverse for all story types)
('hero', 'child', 'Kind', 'Child', '👧', 1),
('hero', 'animal', 'Tier', 'Animal', '🐰', 2),
('hero', 'robot', 'Roboter', 'Robot', '🤖', 3),
('hero', 'wizard', 'Zauberer/Hexe', 'Wizard/Witch', '🧙', 4),
('hero', 'explorer', 'Entdecker/in', 'Explorer', '🧭', 5),
('hero', 'everyday_hero', 'Alltagsheld/in', 'Everyday Hero', '🦸', 6),
('hero', 'surprise', 'Überraschung', 'Surprise', '🎲', 7),

-- Settings (expanded beyond nature/fantasy)
('setting', 'forest', 'Wald', 'Forest', '🌲', 1),
('setting', 'castle', 'Schloss', 'Castle', '🏰', 2),
('setting', 'space', 'Weltraum', 'Space', '🚀', 3),
('setting', 'ocean', 'Meer/Unterwasser', 'Ocean/Underwater', '🌊', 4),
('setting', 'city', 'Stadt', 'City', '🏙️', 5),
('setting', 'school', 'Schule', 'School', '🏫', 6),
('setting', 'home', 'Zuhause', 'Home', '🏠', 7),
('setting', 'farm', 'Bauernhof', 'Farm', '🌾', 8),
('setting', 'surprise', 'Überraschung', 'Surprise', '🎲', 9),

-- Moods (expanded for different story purposes)
('mood', 'calming', 'Beruhigend', 'Calming', '😴', 1),
('mood', 'funny', 'Lustig', 'Funny', '😄', 2),
('mood', 'magical', 'Magisch', 'Magical', '✨', 3),
('mood', 'adventurous', 'Abenteuerlich', 'Adventurous', '🎭', 4),
('mood', 'educational', 'Lehrreich', 'Educational', '📚', 5),
('mood', 'heartwarming', 'Herzerwärmend', 'Heartwarming', '💝', 6),
('mood', 'mysterious', 'Geheimnisvoll', 'Mysterious', '🔮', 7),

-- Genre hints (optional, helps AI understand story type)
('genre', 'bedtime', 'Gutenachtgeschichte', 'Bedtime Story', '🌙', 1),
('genre', 'adventure', 'Abenteuer', 'Adventure', '⚔️', 2),
('genre', 'learning', 'Lerngeschichte', 'Learning Story', '🎓', 3),
('genre', 'family', 'Familiengeschichte', 'Family Story', '👨‍👩‍👧', 4),
('genre', 'memory', 'Erinnerung', 'Memory/Keepsake', '📖', 5)
ON CONFLICT (category, key) DO NOTHING;

-- Enable Row Level Security
ALTER TABLE cfg_story_spark_tags ENABLE ROW LEVEL SECURITY;

-- Public read access (no auth required for tags)
DROP POLICY IF EXISTS "cfg_story_spark_tags_public_read" ON cfg_story_spark_tags;
CREATE POLICY "cfg_story_spark_tags_public_read"
  ON cfg_story_spark_tags
  FOR SELECT
  USING (is_active = true);

-- Service role only for writes (admin)
DROP POLICY IF EXISTS "cfg_story_spark_tags_service_write" ON cfg_story_spark_tags;
CREATE POLICY "cfg_story_spark_tags_service_write"
  ON cfg_story_spark_tags
  FOR ALL
  TO service_role
  USING (true);

-- ============================================
-- Story Spark History Table (Session Domain)
-- Tracks generated stories for uniqueness
-- ============================================

CREATE TABLE IF NOT EXISTS sess_story_spark_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id UUID REFERENCES cnt_books(id) ON DELETE SET NULL,
  tags_hash VARCHAR(64) NOT NULL,
  hero_tag VARCHAR(50) NOT NULL,
  setting_tag VARCHAR(50) NOT NULL,
  mood_tag VARCHAR(50) NOT NULL,
  persona_name VARCHAR(100) NOT NULL,
  conflict_type TEXT,
  emotional_core TEXT,
  narrative_opening TEXT,
  temporal_context TEXT,
  unexpected_element TEXT,
  locale VARCHAR(10) DEFAULT 'de',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for uniqueness checks
CREATE INDEX IF NOT EXISTS idx_sess_story_spark_history_user_tags
  ON sess_story_spark_history(user_id, tags_hash);

-- Index for user's history
CREATE INDEX IF NOT EXISTS idx_sess_story_spark_history_user
  ON sess_story_spark_history(user_id, created_at DESC);

-- Enable Row Level Security
ALTER TABLE sess_story_spark_history ENABLE ROW LEVEL SECURITY;

-- Users can only see their own history
DROP POLICY IF EXISTS "sess_story_spark_history_user_access" ON sess_story_spark_history;
CREATE POLICY "sess_story_spark_history_user_access"
  ON sess_story_spark_history
  FOR ALL
  USING (auth.uid() = user_id);

-- ============================================
-- Updated timestamp trigger for tags
-- ============================================

CREATE OR REPLACE FUNCTION update_cfg_story_spark_tags_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS cfg_story_spark_tags_updated_at ON cfg_story_spark_tags;
CREATE TRIGGER cfg_story_spark_tags_updated_at
  BEFORE UPDATE ON cfg_story_spark_tags
  FOR EACH ROW
  EXECUTE FUNCTION update_cfg_story_spark_tags_updated_at();
