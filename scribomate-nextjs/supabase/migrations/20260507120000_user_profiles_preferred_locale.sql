-- 20260507120000_user_profiles_preferred_locale.sql
--
-- Adds `preferred_locale` to `user_profiles` so we know which language a user
-- prefers without re-deriving it from cookies on every email send. Powers
-- locale-aware auth emails (Welcome, Password-Reset, Email-Confirmation).
--
-- The column is nullable + defaults to 'de' (DACH primary market). Backfill
-- of existing rows uses the same default — there's no historical signal
-- (cookies aren't persisted server-side prior to this migration).
--
-- The `handle_new_user` trigger is also extended to read the locale from
-- `auth.users.raw_user_meta_data.preferred_locale` if the client passes it
-- during sign-up, falling back to 'de'.
--
-- @since i18n-marketing-migration

-- ---------------------------------------------------------------------------
-- 1. Column + named CHECK constraint (idempotent across re-runs)
--    Postgres 15+ optimizes ADD COLUMN with NOT NULL DEFAULT to a metadata-
--    only operation (no table rewrite), so this is safe on production-sized
--    user_profiles tables.
--
--    The constraint is added in a separate statement so we can DROP any
--    auto-generated name (`_check`) from prior ad-hoc applies and replace it
--    with our deterministic name (`_chk`) — guaranteeing the same name in
--    every env. Future locale additions ('fr', 'es') can then DROP/ADD this
--    constraint by name without guessing.
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS preferred_locale text NOT NULL DEFAULT 'de';

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_preferred_locale_check;

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_preferred_locale_chk;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_preferred_locale_chk
  CHECK (preferred_locale IN ('de', 'en'));

COMMENT ON COLUMN public.user_profiles.preferred_locale IS
  'Bevorzugte UI- und Email-Sprache des Users. Wird beim Sign-Up aus dem '
  '`i18nextLng`-Cookie via user_metadata gesetzt; nachträglich änderbar via '
  'Settings → Preferences. Treibt die Locale-Wahl bei Auth-Email-Templates.';

-- ---------------------------------------------------------------------------
-- 3. handle_new_user: Locale aus user_metadata übernehmen
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_locale text;
BEGIN
  -- Read the client-supplied locale; fall back to 'de'.
  v_locale := COALESCE(
    NEW.raw_user_meta_data->>'preferred_locale',
    'de'
  );
  -- Coerce unknown values to 'de' (defense-in-depth — the CHECK constraint
  -- would also reject them, but we'd rather not abort sign-up over a typo).
  IF v_locale NOT IN ('de', 'en') THEN
    v_locale := 'de';
  END IF;

  INSERT INTO public.user_profiles (id, email, tier, preferred_locale)
  VALUES (NEW.id, NEW.email, 'registered', v_locale);
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    RETURN NEW;
END;
$$;
