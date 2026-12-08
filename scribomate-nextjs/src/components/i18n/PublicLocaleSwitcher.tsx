'use client';

/**
 * PublicLocaleSwitcher — marketing-zone toggle as a real URL link.
 *
 * Navigates via `<Link>` to the locale sister URL. Benefits:
 *   - The browser URL changes along (shareable, bookmarkable)
 *   - Googlebot sees the switcher as an internal link → better crawling
 *   - Cookie sync happens automatically via proxy.ts on the next request
 *
 * Target-URL resolution strategy (in this order):
 *   1. `overrideTargetPath` prop (set explicitly by a Server Component)
 *   2. **DOM `<link rel="alternate" hreflang>`** — the server-rendered
 *      `generateMetadata` already emits correct hreflang tags, including the
 *      pairs for blog posts with different EN slugs (via translation_group_id).
 *      Reading them from the DOM is the semantically cleanest way to reuse the
 *      same truth instead of guessing the locale sister on the client.
 *   3. Fallback: `localizedHref(pathname)` — works for static pages with an
 *      identical path structure (pricing, FAQ, legal, etc.).
 *
 * If the server render emitted no hreflang tag for the target locale
 * (e.g. because no translation exists), the switcher is hidden instead of
 * linking to a 404 URL.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_LOCALE,
  ENABLED_LOCALES,
  LOCALES,
  extractLocaleFromPath,
  isMarketingPath,
  localizedHref,
  type Locale,
} from '@/lib/i18n/locale';

interface Props {
  /** When true, renders a compact pill (default). When false, render larger buttons. */
  compact?: boolean;
  /**
   * Explicit override for the sister-URL. Only needed when the page wants to
   * skip the hreflang-based DOM lookup — usually the Server-rendered hreflang
   * is correct and this prop is unnecessary.
   */
  overrideTargetPath?: string;
}

/**
 * Reads the `<link rel="alternate" hreflang="<locale>">` href from the
 * document head. Returns `{ href, mounted }` so callers can distinguish
 * "we haven't checked yet" (server-side or pre-hydration) from "we checked
 * and there's no alternate" (= page has no translation in this locale).
 */
function useAlternateHref(targetLocale: Locale, pathname: string): { href: string | null; mounted: boolean } {
  const [state, setState] = useState<{ href: string | null; mounted: boolean }>({
    href: null,
    mounted: false,
  });

  useEffect(() => {
    const tag = document.querySelector<HTMLLinkElement>(
      `link[rel="alternate"][hreflang="${targetLocale}"]`,
    );
    // CRITICAL: use getAttribute('href'), NOT `.href`. The DOM property
    // resolves to a fully-qualified absolute URL, which Next.js `<Link>`
    // treats as an external link → triggers a full page reload instead of
    // client-side routing. The raw attribute keeps the value as authored
    // (typically absolute, but pathname-only after URL parsing below).
    const raw = tag?.getAttribute('href') ?? null;
    let pathOnly = raw;
    if (raw) {
      try {
        // Normalize: extract just the pathname so <Link> uses internal routing.
        pathOnly = new URL(raw, window.location.origin).pathname;
      } catch {
        pathOnly = raw;
      }
    }
    // Re-runs on `pathname` changes too — after client-side route transitions
    // the alternate-link in `<head>` updates and we need to re-read it,
    // otherwise the switcher would link to the prior page's alternate URL.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ href: pathOnly, mounted: true });
  }, [targetLocale, pathname]);

  return state;
}

/** Pages where missing hreflang means "no translation exists" — hide switcher. */
function pathRequiresAlternate(pathname: string): boolean {
  const stripped = pathname.replace(/^\/en(?=\/|$)/, '');
  // /blog/[category]/[slug] (Blog-Detail) and /channels/[channel]/[slug] (Book-Detail)
  // are the locale-pair-specific paths.
  return /^\/blog\/[^/]+\/[^/]+\/?$/.test(stripped)
    || /^\/channels\/[^/]+\/[^/]+\/?$/.test(stripped);
}

export function PublicLocaleSwitcher({ compact = true, overrideTargetPath }: Props) {
  const pathname = usePathname() ?? '/';
  const currentLocale: Locale = extractLocaleFromPath(pathname);
  const targetLocale: Locale = useMemo(
    () =>
      currentLocale === DEFAULT_LOCALE
        ? LOCALES.find((l) => l !== DEFAULT_LOCALE) ?? DEFAULT_LOCALE
        : DEFAULT_LOCALE,
    [currentLocale],
  );

  const { href: alternateHref, mounted } = useAlternateHref(targetLocale, pathname);

  // Nothing to offer when only one language is served. Otherwise the switcher
  // would lead to an `/en/` URL that the proxy immediately bounces back via
  // 307 — a button that seemingly does nothing. As soon as `ENABLED_LOCALES`
  // contains English again, it reappears on its own.
  if (ENABLED_LOCALES.length < 2) return null;

  // Hide on App pages (logged-in area) — they keep the i18next-based toggle.
  if (!isMarketingPath(pathname) && !overrideTargetPath) return null;

  // For pair-specific paths (Blog-Detail, Channel-Book-Detail) we MUST have a
  // hreflang in the DOM — the URL-mapping isn't trivial (different EN-slug)
  // and the fallback would 404. Hide post-mount when no alternate is found.
  if (mounted && pathRequiresAlternate(pathname) && !alternateHref && !overrideTargetPath) {
    return null;
  }

  // Resolution order: explicit override → server-rendered hreflang → fallback.
  const fallbackPath = localizedHref(pathname, targetLocale);
  const targetPath = overrideTargetPath ?? alternateHref ?? fallbackPath;

  // UX convention (matches the old app toggle): the label shows the CURRENTLY
  // ACTIVE language, a click switches to the other one. That way the user sees
  // at a glance which language is shown — and the hover hint tells what
  // happens after the click.
  const activeLabel = currentLocale.toUpperCase();
  const targetLabel = targetLocale.toUpperCase();

  if (compact) {
    return (
      <Link
        href={targetPath}
        aria-label={`Current language ${activeLabel}, switch to ${targetLabel}`}
        title={`${activeLabel} → ${targetLabel}`}
        hrefLang={targetLocale}
        className="px-3 py-1.5 rounded-full border border-border bg-highlight text-text-muted font-bold text-[10px] tracking-widest hover:text-text-primary hover:border-violet-500/50 transition-all duration-300 cursor-pointer outline-none min-w-[48px] text-center"
      >
        {activeLabel}
      </Link>
    );
  }

  return (
    <Link
      href={targetPath}
      aria-label={`Current language ${activeLabel}, switch to ${targetLabel}`}
      title={`${activeLabel} → ${targetLabel}`}
      hrefLang={targetLocale}
      className="px-4 py-2 rounded-lg border border-purple-500/30 bg-purple-500/10 text-purple-600 font-medium hover:bg-purple-500/20 hover:border-purple-400/50 hover:text-purple-700 transition-all duration-300 cursor-pointer outline-none"
    >
      {activeLabel}
    </Link>
  );
}

/**
 * Read-only display of the active locale for non-Marketing pages, or an
 * inline help text when the page can't be switched. Defaults to a no-op.
 *
 * Provided so callers can render *something* without conditional logic at
 * the call site — but most use cases should just use the conditional
 * `null`-return of `PublicLocaleSwitcher` directly.
 */
export function ActiveLocaleBadge() {
  const { i18n } = useTranslation();
  return (
    <span className="px-3 py-1.5 rounded-full border border-border bg-highlight text-text-muted font-bold text-[10px] tracking-widest min-w-[48px] text-center">
      {i18n.language?.toLowerCase().startsWith('en') ? 'EN' : 'DE'}
    </span>
  );
}
