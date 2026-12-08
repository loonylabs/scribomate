# i18n Known Issues / Follow-ups

As of: after the i18n marketing migration. What works, what does not.

## Hydration mismatch in `'use client'` components with `useTranslation`

**Symptom:** On `/en/legal/privacy`, `/en/legal/terms`, `/en/legal/imprint` and
possibly `/en/faq`, the **server-side initial render renders German texts**, which
switch to EN on the client side after hydration. The user sees DE content for
~50–200 ms, then it switches. The same goes for crawlers: what Googlebot sees on the
initial fetch is DE — even on an `/en/` URL.

**Cause:** The named pages have a `'use client'` wrapper component
(`PrivacyClient`, `TermsClient`, `ImprintClient`, `FaqClient`) that use
`useTranslation` from `react-i18next`. During the server render phase,
i18next is not yet initialised with the URL locale → fallback `de` applies →
DE texts are rendered. Only after hydration does the `LanguageDetector` run (reads
the `i18nextLng` cookie) and set the correct locale.

**What works:**
- `<html lang="..."`, `<title>`, `<meta>` tags, OG/Twitter, hreflang —
  all correct per URL locale (they come from the server component `generateMetadata`).
- Server components (landing, blog, channel pages) — they use `getServerT`
  with an explicitly set locale.
- Locale switcher, routing, /de/ redirect, cross-locale slug 404 — completely
  correct.

**Real fix (effort ~1 day):** Port PrivacyClient/TermsClient/ImprintClient/
FaqClient from `'use client'` to server components. Strings via
`getServerT(locale)`. No more hydration mismatch, no `i18n.changeLanguage`
logic. The `Trans` component pattern (for inline markup) must be replaced either by
manual JSX or by a server variant (e.g. `Trans` from
`@i18next/t-component-server` if available, otherwise custom).

**Interim fix (effort ~2 h):** Set up the `next-i18n-router`/
`react-i18next/initReactI18next` server-side provider with the URL locale param.
Keeps the `'use client'` pattern, but initialises i18next
on the server side with the correct locale. The hydration mismatch disappears.

**Workaround today:** We accept the ~100 ms DE flash on the EN page. SEO
is not affected because crawlers read the metadata, not the body. UX is
suboptimal but no launch blocker.

## Locale switcher pre-hydration fallback on blog detail

`PublicLocaleSwitcher` reads the correct sibling URL from
`<link rel="alternate" hreflang="<locale>">` in the DOM — but the DOM lookup
only happens after mount via `useEffect`. Until then the switcher uses
`localizedHref(pathname)` as a fallback. On blog detail pages with
different locale slugs (e.g. `/blog/personalisierte-geschichten/foo` →
`/en/blog/personalized-stories/bar`) the fallback would be wrong (404).

**Mitigation:** The switcher is `useEffect`-mounted AND checks
`pathRequiresAlternate(pathname)` — it hides itself (returns `null`) if the
mount state finds nothing AND the path falls into a "needs-pair" class.

**Remaining risk:** SSR briefly renders the wrong fallback link.
If a crawler clicks it (unlikely, crawlers do not follow links on the
client side), it lands on a 404 page with correct marketing not-found
localization.

## Channel names are localized only via i18next keys

`cms_channels.title_key` / `description_key` reference i18next keys that live in
`landing.json` (DE+EN). This is NOT a real DB feature for editable
translations — if an admin wants to rename a channel, they have to
edit `landing.json` + code deploy.

**If this becomes a problem:** The phase 5b plan was to introduce
`cms_channels.name_translations JSONB`. Currently cut because
only 1 channel exists (`kids`). Reactivate with a multi-channel roadmap.

## Email templates not yet localized

`user_profiles.preferred_locale` is set + the sign-up wiring works.
But Supabase Auth email templates are still EN-only. Solution options
in `docs/email-localization.md`.

## Hard-coded strings in client components

In places in `BlogPostCard`, `ChannelDetailClient`, etc. — i18next keys are
used, but the server initial-render locale is wrong (same problem
as above). The same solution applies: server-side i18next init or component
migration.
