/**
 * Landing OG Image Route (Satori, public, locale-aware)
 *
 * Renders the 1200×630 OG image for the public landing page (Mock D port).
 * Returns PNG bytes. Wired into `Metadata.openGraph.images` of
 *   - `src/app/layout.tsx` (default for all pages)
 *   - `src/app/(marketing)/[locale]/page.tsx` (overrides per locale)
 *
 * Why this lives at /api/og/landing/[locale]/ and not as the Next.js
 * `opengraph-image.tsx` file convention: Next 16 Turbopack does not compile
 * `opengraph-image.tsx` files placed inside route groups
 * (`(marketing)/...`), and the landing page is inside such a group. Same
 * workaround the blog-cover route uses — see
 * `src/app/api/cms/blog-cover/[category]/[slug]/route.ts`.
 *
 * Caching (3 layers):
 *   A) Browser / CDN: 24h immutable
 *   B) Module-scope font cache: Google Fonts fetched once per container
 *   C) Module-scope PNG cache keyed by locale (just 2 entries) + inflight
 *      dedup so parallel cold-container requests share the render.
 */

import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';
import { isValidLocale, type Locale } from '@/lib/i18n/locale';
import { getServerT } from '@/lib/i18n/server';
import { OG_SIZE, renderLandingOg } from '@/lib/landing/og-design';

export const runtime = 'nodejs';

const ONE_DAY_SECONDS = 86400;

// ───────────────────────────────────────────────────────────────────────────
// Layer B — Font cache (module scope, single fetch per container lifetime)
// ───────────────────────────────────────────────────────────────────────────

interface FontBundle {
  loraRegular: ArrayBuffer;
  loraSemibold: ArrayBuffer;
  loraItalic: ArrayBuffer;
  interMedium: ArrayBuffer;
  interBold: ArrayBuffer;
}

let fontPromise: Promise<FontBundle> | null = null;

async function loadGoogleFont(family: string, weight: number, italic = false): Promise<ArrayBuffer> {
  const ital = italic ? 'ital,wght@1,' : 'wght@';
  const css = await fetch(
    `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:${ital}${weight}&display=swap`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible)' } },
  ).then((r) => r.text());
  const match = css.match(/src: url\(([^)]+)\)/);
  if (!match?.[1]) throw new Error(`Font not found: ${family} ${weight}${italic ? ' italic' : ''}`);
  return fetch(match[1]).then((r) => r.arrayBuffer());
}

function loadFontsCached(): Promise<FontBundle> {
  if (!fontPromise) {
    fontPromise = Promise.all([
      loadGoogleFont('Lora', 500),
      loadGoogleFont('Lora', 600),
      loadGoogleFont('Lora', 500, true),
      loadGoogleFont('Inter', 500),
      loadGoogleFont('Inter', 700),
    ]).then(([loraRegular, loraSemibold, loraItalic, interMedium, interBold]) => ({
      loraRegular,
      loraSemibold,
      loraItalic,
      interMedium,
      interBold,
    }));
    fontPromise.catch(() => {
      fontPromise = null;
    });
  }
  return fontPromise;
}

// ───────────────────────────────────────────────────────────────────────────
// Layer C — PNG cache (just 2 locales, in-memory) + inflight dedup
// ───────────────────────────────────────────────────────────────────────────

const pngCache = new Map<Locale, Uint8Array>();
const inflight = new Map<Locale, Promise<Uint8Array>>();

async function generatePng(locale: Locale): Promise<Uint8Array> {
  const [fonts, t] = await Promise.all([loadFontsCached(), getServerT(locale)]);

  const element = renderLandingOg({
    locale,
    headlinePrefix: t('landing.meta.og.headlinePrefix'),
    headlineHighlight: t('landing.meta.og.headlineHighlight'),
    headlineSuffix: t('landing.meta.og.headlineSuffix'),
    subline: t('landing.meta.og.subline'),
  });

  const response = new ImageResponse(element, {
    ...OG_SIZE,
    fonts: [
      { name: 'Lora', data: fonts.loraRegular, weight: 500, style: 'normal' },
      { name: 'Lora', data: fonts.loraSemibold, weight: 600, style: 'normal' },
      { name: 'Lora', data: fonts.loraItalic, weight: 500, style: 'italic' },
      { name: 'Inter', data: fonts.interMedium, weight: 500, style: 'normal' },
      { name: 'Inter', data: fonts.interBold, weight: 700, style: 'normal' },
    ],
  });
  return new Uint8Array(await response.arrayBuffer());
}

async function renderForLocale(locale: Locale): Promise<Uint8Array> {
  // In dev, skip the module-scope cache so design edits show up without a
  // server restart. The browser-side Cache-Control still applies in prod.
  const useCache = process.env.NODE_ENV === 'production';
  if (useCache) {
    const cached = pngCache.get(locale);
    if (cached) return cached;

    const pending = inflight.get(locale);
    if (pending) return pending;
  } else {
    const pending = inflight.get(locale);
    if (pending) return pending;
  }

  const promise = generatePng(locale)
    .then((bytes) => {
      if (useCache) pngCache.set(locale, bytes);
      return bytes;
    })
    .finally(() => {
      inflight.delete(locale);
    });
  inflight.set(locale, promise);
  return promise;
}

// ───────────────────────────────────────────────────────────────────────────
// Handler
// ───────────────────────────────────────────────────────────────────────────

interface Params {
  params: Promise<{ locale: string }>;
}

export async function GET(_req: NextRequest, { params }: Params) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) {
    return new Response('Not found', { status: 404 });
  }

  const bytes = await renderForLocale(rawLocale);

  return new Response(bytes as BodyInit, {
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': `public, max-age=${ONE_DAY_SECONDS}, s-maxage=${ONE_DAY_SECONDS}, immutable`,
    },
  });
}
