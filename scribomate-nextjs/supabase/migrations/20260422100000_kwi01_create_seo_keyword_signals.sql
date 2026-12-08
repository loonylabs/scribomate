-- ============================================================================
-- Migration: KWI01 — Create seo_keyword_signals
-- Story: kwi01_foundation-youtube-legal
--
-- Purpose:
-- Create the foundation table for the Keyword Intelligence Engine.
-- Stores aggregated keyword market signals from YouTube (this story),
-- Spotify and Apple Books (kwi02). Fully anonymous — no user data is
-- stored here. Composite PK on (keyword, language) is used so each
-- keyword has exactly one row per locale, with platform-specific data
-- as sparse columns.
--
-- This migration also introduces the new domain prefix `seo_` for all
-- keyword-intelligence and SEO-related reference tables.
--
-- Idempotent: re-running is a no-op thanks to IF NOT EXISTS.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.seo_keyword_signals (
  keyword TEXT NOT NULL,
  language CHAR(2) NOT NULL,

  -- YouTube signals (Story kwi01)
  yt_rank SMALLINT,
  yt_related JSONB,
  yt_last_fetched_at TIMESTAMPTZ,

  -- Spotify signals (Story kwi02)
  spotify_result_count INTEGER,
  spotify_top_popularity SMALLINT,
  spotify_last_fetched_at TIMESTAMPTZ,

  -- iTunes / Apple Books signals (Story kwi02)
  itunes_book_count INTEGER,
  itunes_audiobook_count INTEGER,
  itunes_top_popularity SMALLINT,
  itunes_last_fetched_at TIMESTAMPTZ,

  -- Meta
  genre_tags TEXT[] NOT NULL DEFAULT '{}',
  fetch_count INTEGER NOT NULL DEFAULT 1,
  last_fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (keyword, language)
);

-- Index for cron refresh queries (stale keyword detection)
CREATE INDEX IF NOT EXISTS idx_seo_kw_signals_refresh
  ON public.seo_keyword_signals (language, last_fetched_at);

-- Index for prefix/keyword lookup queries (PlotDialog autocomplete)
CREATE INDEX IF NOT EXISTS idx_seo_kw_signals_lookup
  ON public.seo_keyword_signals (keyword);

-- Table + column documentation
COMMENT ON TABLE public.seo_keyword_signals IS
  'Aggregated keyword market signals from YouTube, Spotify, and Apple Books. Fully anonymous — no user data stored. Used for SEO opportunity scoring in Plot Management and Export Studio. Primary key is (keyword, language) — one row per keyword per locale.';

COMMENT ON COLUMN public.seo_keyword_signals.keyword IS
  'Lowercase keyword string (e.g. "dinosaurier kinderbuch"). Must not contain PII.';

COMMENT ON COLUMN public.seo_keyword_signals.language IS
  'ISO 639-1 two-letter language code (currently "de" or "en").';

COMMENT ON COLUMN public.seo_keyword_signals.yt_rank IS
  'YouTube autocomplete position (1 = top suggestion, 20 = lowest tracked). NULL = not in autocomplete for this query at last fetch.';

COMMENT ON COLUMN public.seo_keyword_signals.yt_related IS
  'JSONB array of related suggestion terms returned by YouTube for this query. Reserved for future use.';

COMMENT ON COLUMN public.seo_keyword_signals.spotify_result_count IS
  'Total audiobook search results on Spotify for this keyword. Higher = more existing competition.';

COMMENT ON COLUMN public.seo_keyword_signals.spotify_top_popularity IS
  'Average Spotify popularity score (0-100) of the top 3-5 audiobook results. Proxy for competitor strength.';

COMMENT ON COLUMN public.seo_keyword_signals.itunes_book_count IS
  'Total ebook search results on iTunes Store for this keyword.';

COMMENT ON COLUMN public.seo_keyword_signals.itunes_audiobook_count IS
  'Total audiobook search results on iTunes Store for this keyword.';

COMMENT ON COLUMN public.seo_keyword_signals.itunes_top_popularity IS
  'Computed popularity score of top 3-5 iTunes results (0-100), derived from userRatingCount × averageUserRating.';

COMMENT ON COLUMN public.seo_keyword_signals.genre_tags IS
  'Genre/category tags attached by the seeder or enrichment service (e.g. {gute_nacht, kinder, fantasie}). Used for cluster queries in Export Studio.';

COMMENT ON COLUMN public.seo_keyword_signals.fetch_count IS
  'How many times this keyword has been fetched/queried. Proxy for popularity in user requests. Used by cron to prioritize hot keywords.';

COMMENT ON COLUMN public.seo_keyword_signals.last_fetched_at IS
  'Last time any platform data was written for this keyword. Used by cron refresh to detect stale rows.';

-- Enable RLS with NO policies — effectively admin/service-role only.
-- Users never read this table directly; they go through /api/seo/keywords/*
-- routes which run with the user's session but query via the service role
-- client (this table has no user_id column, so there's no per-user scope).
ALTER TABLE public.seo_keyword_signals ENABLE ROW LEVEL SECURITY;
