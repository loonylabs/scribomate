-- ============================================================
-- Migration: Create CMS tables for unified content management
-- Story: cms01_cms-foundation
-- Description: Creates cms_channels and cms_channel_books tables
--              for managing public content discovery (channels, book assignments)
-- ============================================================

-- Table 1: Channels (the top-level grouping)
CREATE TABLE cms_channels (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            VARCHAR(50) NOT NULL UNIQUE,
  emoji           VARCHAR(10) NOT NULL,
  accent_color    VARCHAR(50) NOT NULL,
  title_key       VARCHAR(100) NOT NULL,
  description_key VARCHAR(100) NOT NULL,
  platform_links  JSONB NOT NULL DEFAULT '{}',
  display_order   INT NOT NULL DEFAULT 0,
  is_active       BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE cms_channels IS 'Content channels for public content discovery (e.g., Scribomate Kids)';
COMMENT ON COLUMN cms_channels.name IS 'URL-safe identifier, used in routes: /channels/[name]';
COMMENT ON COLUMN cms_channels.platform_links IS 'YouTube/Spotify channel URLs per locale: { youtube_de, youtube_en, spotify_de, spotify_en }';
COMMENT ON COLUMN cms_channels.is_active IS 'Only active channels are shown on public pages';

-- Table 2: Books assigned to channels (with locale-specific metadata)
CREATE TABLE cms_channel_books (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id      UUID NOT NULL REFERENCES cms_channels(id) ON DELETE CASCADE,
  book_id         UUID NOT NULL REFERENCES cnt_books(id) ON DELETE CASCADE,
  locale          VARCHAR(5) NOT NULL,
  slug            VARCHAR(255),
  seo_description TEXT,
  platform_links  JSONB NOT NULL DEFAULT '{}',
  is_featured     BOOLEAN NOT NULL DEFAULT false,
  display_order   INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE cms_channel_books IS 'Books assigned to channels — existence in this table = publicly visible';
COMMENT ON COLUMN cms_channel_books.locale IS 'Language variant: de=German, en=English';
COMMENT ON COLUMN cms_channel_books.slug IS 'URL-safe slug, globally unique when set';
COMMENT ON COLUMN cms_channel_books.platform_links IS 'YouTube/Spotify URLs for this specific book+locale: { youtube, spotify }';
COMMENT ON COLUMN cms_channel_books.is_featured IS 'When true, shown in landing page featured section';

-- Indexes
CREATE UNIQUE INDEX idx_cms_channel_books_unique
  ON cms_channel_books(channel_id, book_id, locale);

CREATE UNIQUE INDEX idx_cms_channel_books_slug
  ON cms_channel_books(slug) WHERE slug IS NOT NULL;

CREATE INDEX idx_cms_channel_books_channel
  ON cms_channel_books(channel_id);

CREATE INDEX idx_cms_channel_books_book
  ON cms_channel_books(book_id);

CREATE INDEX idx_cms_channel_books_featured
  ON cms_channel_books(is_featured) WHERE is_featured = true;

-- RLS
ALTER TABLE cms_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE cms_channel_books ENABLE ROW LEVEL SECURITY;

-- Channels: everyone can read (public content discovery)
CREATE POLICY cms_channels_select_public
  ON cms_channels FOR SELECT
  TO authenticated, anon
  USING (true);

-- Channel books: everyone can read (public content)
CREATE POLICY cms_channel_books_select_public
  ON cms_channel_books FOR SELECT
  TO authenticated, anon
  USING (true);

-- Write policies: admin uses service role client (bypasses RLS)
-- No INSERT/UPDATE/DELETE policies needed for regular users

-- ============================================================
-- Seed data: 4 initial channels
-- ============================================================
INSERT INTO cms_channels (name, emoji, accent_color, title_key, description_key, display_order, is_active)
VALUES
  ('kids',     '🧸', 'text-red-400',    'channels.lines.kids.title',     'channels.lines.kids.description',     1, true),
  ('teens',    '🎧', 'text-purple-400', 'channels.lines.teens.title',    'channels.lines.teens.description',    2, false),
  ('classics', '📚', 'text-amber-400',  'channels.lines.classics.title', 'channels.lines.classics.description', 3, false),
  ('romance',  '💕', 'text-pink-400',   'channels.lines.romance.title',  'channels.lines.romance.description',  4, false);
