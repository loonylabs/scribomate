-- Migration: 004_entity_schema.sql
-- Description: Entity Schema Refactoring - World, Entity, BookEntity, BookSection tables
-- Date: 2025-12-25
-- Story: docs/stories/entity-schema-refactoring.md

-- =============================================================================
-- 1. ENABLE PGVECTOR EXTENSION
-- =============================================================================
-- Note: This may require superuser privileges. If running on Supabase hosted,
-- enable via Dashboard > Database > Extensions > vector
CREATE EXTENSION IF NOT EXISTS vector;

-- =============================================================================
-- 2. CNT_WORLDS TABLE
-- =============================================================================
-- Universe container - every book belongs to a world
CREATE TABLE IF NOT EXISTS public.cnt_worlds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Untitled World',
  description TEXT,
  default_genre JSONB,
  default_tone TEXT CHECK (default_tone IS NULL OR default_tone IN ('dark', 'light', 'humorous', 'dramatic', 'neutral')),
  cover_image_url TEXT,
  tags TEXT[] DEFAULT '{}',
  embedding VECTOR(1536),
  embedding_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for cnt_worlds
CREATE INDEX IF NOT EXISTS idx_cnt_worlds_user_id ON public.cnt_worlds(user_id);
CREATE INDEX IF NOT EXISTS idx_cnt_worlds_created_at ON public.cnt_worlds(user_id, created_at DESC);

-- RLS for cnt_worlds
ALTER TABLE public.cnt_worlds ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cnt_worlds_select" ON public.cnt_worlds
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "cnt_worlds_insert" ON public.cnt_worlds
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "cnt_worlds_update" ON public.cnt_worlds
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "cnt_worlds_delete" ON public.cnt_worlds
  FOR DELETE USING (auth.uid() = user_id);

-- Updated_at trigger
CREATE TRIGGER update_cnt_worlds_timestamp
  BEFORE UPDATE ON public.cnt_worlds
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Grant access
GRANT ALL ON public.cnt_worlds TO authenticated;

-- =============================================================================
-- 3. CNT_ENTITIES TABLE
-- =============================================================================
-- Characters, locations, factions, items, lore_rules, events
CREATE TABLE IF NOT EXISTS public.cnt_entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.auth_user_profiles(id) ON DELETE CASCADE,
  world_id UUID NOT NULL REFERENCES public.cnt_worlds(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('character', 'location', 'faction', 'item', 'lore_rule', 'event')),
  name TEXT NOT NULL,
  description TEXT,
  data JSONB NOT NULL DEFAULT '{}',
  embedding VECTOR(1536),
  embedding_updated_at TIMESTAMPTZ,
  tags TEXT[] DEFAULT '{}',
  display_order INT DEFAULT 0,
  is_template BOOLEAN DEFAULT FALSE,
  template_source_id UUID REFERENCES public.cnt_entities(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for cnt_entities
CREATE INDEX IF NOT EXISTS idx_cnt_entities_user_id ON public.cnt_entities(user_id);
CREATE INDEX IF NOT EXISTS idx_cnt_entities_world_id ON public.cnt_entities(world_id);
CREATE INDEX IF NOT EXISTS idx_cnt_entities_type ON public.cnt_entities(world_id, entity_type);
CREATE INDEX IF NOT EXISTS idx_cnt_entities_name ON public.cnt_entities(world_id, name);

-- RLS for cnt_entities
ALTER TABLE public.cnt_entities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cnt_entities_select" ON public.cnt_entities
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "cnt_entities_insert" ON public.cnt_entities
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "cnt_entities_update" ON public.cnt_entities
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "cnt_entities_delete" ON public.cnt_entities
  FOR DELETE USING (auth.uid() = user_id);

-- Updated_at trigger
CREATE TRIGGER update_cnt_entities_timestamp
  BEFORE UPDATE ON public.cnt_entities
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Grant access
GRANT ALL ON public.cnt_entities TO authenticated;

-- =============================================================================
-- 4. MODIFY CNT_BOOKS - ADD WORLD_ID
-- =============================================================================
-- Add world_id foreign key to existing cnt_books table
ALTER TABLE public.cnt_books
  ADD COLUMN IF NOT EXISTS world_id UUID REFERENCES public.cnt_worlds(id) ON DELETE SET NULL;

-- Index for world lookup
CREATE INDEX IF NOT EXISTS idx_cnt_books_world_id ON public.cnt_books(world_id);

-- =============================================================================
-- 5. CNT_BOOK_ENTITIES JOIN TABLE
-- =============================================================================
-- Links entities to books with role and overrides
CREATE TABLE IF NOT EXISTS public.cnt_book_entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id UUID NOT NULL REFERENCES public.cnt_books(id) ON DELETE CASCADE,
  entity_id UUID NOT NULL REFERENCES public.cnt_entities(id) ON DELETE CASCADE,
  role TEXT,
  overrides JSONB DEFAULT '{}',
  notes TEXT,
  display_order INT DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(book_id, entity_id)
);

-- Indexes for cnt_book_entities
CREATE INDEX IF NOT EXISTS idx_cnt_book_entities_book_id ON public.cnt_book_entities(book_id);
CREATE INDEX IF NOT EXISTS idx_cnt_book_entities_entity_id ON public.cnt_book_entities(entity_id);

-- RLS for cnt_book_entities (via book ownership)
ALTER TABLE public.cnt_book_entities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cnt_book_entities_select" ON public.cnt_book_entities
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.cnt_books WHERE id = book_id AND user_id = auth.uid())
  );

CREATE POLICY "cnt_book_entities_insert" ON public.cnt_book_entities
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.cnt_books WHERE id = book_id AND user_id = auth.uid())
  );

CREATE POLICY "cnt_book_entities_update" ON public.cnt_book_entities
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.cnt_books WHERE id = book_id AND user_id = auth.uid())
  );

CREATE POLICY "cnt_book_entities_delete" ON public.cnt_book_entities
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.cnt_books WHERE id = book_id AND user_id = auth.uid())
  );

-- Grant access
GRANT ALL ON public.cnt_book_entities TO authenticated;

-- =============================================================================
-- 6. CNT_BOOK_SECTIONS TABLE
-- =============================================================================
-- One row per section with all pipeline data
CREATE TABLE IF NOT EXISTS public.cnt_book_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id UUID NOT NULL REFERENCES public.cnt_books(id) ON DELETE CASCADE,
  section_order INT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,

  -- Section Creator Pipeline Data
  beats JSONB DEFAULT '[]',
  selected_beat JSONB,
  drafts JSONB DEFAULT '[]',
  selected_draft JSONB,
  critique_categories JSONB DEFAULT '[]',
  rewrite JSONB,
  summary JSONB,

  -- UI state for section creator
  suggestions JSONB DEFAULT '{}',
  pinned_items JSONB DEFAULT '{}',

  -- Pipeline status
  current_step TEXT DEFAULT 'beats' CHECK (current_step IN ('beats', 'drafts', 'critique', 'rewrite', 'summary')),
  status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'in_progress', 'finalized')),

  -- RAG support
  embedding VECTOR(1536),
  embedding_updated_at TIMESTAMPTZ,

  -- Metrics
  word_count INT DEFAULT 0,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Ensure section order is unique per book
  UNIQUE(book_id, section_order)
);

-- Indexes for cnt_book_sections
CREATE INDEX IF NOT EXISTS idx_cnt_book_sections_book_id ON public.cnt_book_sections(book_id);
CREATE INDEX IF NOT EXISTS idx_cnt_book_sections_order ON public.cnt_book_sections(book_id, section_order);
CREATE INDEX IF NOT EXISTS idx_cnt_book_sections_status ON public.cnt_book_sections(book_id, status);

-- RLS for cnt_book_sections (via book ownership)
ALTER TABLE public.cnt_book_sections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cnt_book_sections_select" ON public.cnt_book_sections
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.cnt_books WHERE id = book_id AND user_id = auth.uid())
  );

CREATE POLICY "cnt_book_sections_insert" ON public.cnt_book_sections
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.cnt_books WHERE id = book_id AND user_id = auth.uid())
  );

CREATE POLICY "cnt_book_sections_update" ON public.cnt_book_sections
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.cnt_books WHERE id = book_id AND user_id = auth.uid())
  );

CREATE POLICY "cnt_book_sections_delete" ON public.cnt_book_sections
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.cnt_books WHERE id = book_id AND user_id = auth.uid())
  );

-- Updated_at trigger
CREATE TRIGGER update_cnt_book_sections_timestamp
  BEFORE UPDATE ON public.cnt_book_sections
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Grant access
GRANT ALL ON public.cnt_book_sections TO authenticated;

-- =============================================================================
-- 7. VERIFICATION QUERIES (for manual testing)
-- =============================================================================
-- Run these after migration to verify:
/*
-- Check tables exist
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
AND table_name IN ('cnt_worlds', 'cnt_entities', 'cnt_book_entities', 'cnt_book_sections');

-- Check RLS enabled
SELECT tablename, rowsecurity FROM pg_tables
WHERE schemaname = 'public' AND tablename LIKE 'cnt_%';

-- Check foreign keys
SELECT tc.table_name, kcu.column_name, ccu.table_name AS foreign_table
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu ON tc.constraint_name = kcu.constraint_name
JOIN information_schema.constraint_column_usage AS ccu ON ccu.constraint_name = tc.constraint_name
WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_name LIKE 'cnt_%';

-- Check pgvector extension
SELECT * FROM pg_extension WHERE extname = 'vector';

-- Check embedding columns
SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE column_name = 'embedding' AND table_schema = 'public';
*/
