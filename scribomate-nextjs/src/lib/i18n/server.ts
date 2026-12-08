// Server-only by virtue of importing next/headers (cookies/headers from
// Next's server runtime). Importing from a Client Component or Pages
// Router file produces a build-time error.
import { cookies, headers } from 'next/headers';

import enCommon from '@/../public/locales/en/common.json';
import enWhiteboard from '@/../public/locales/en/whiteboard.json';
import enBookCreator from '@/../public/locales/en/book-creator.json';
import enSectionCreator from '@/../public/locales/en/section-creator.json';
import enExportStudio from '@/../public/locales/en/export-studio.json';
import enSettings from '@/../public/locales/en/settings.json';
import enLanding from '@/../public/locales/en/landing.json';
import enTranslation from '@/../public/locales/en/translation.json';
import enVoice from '@/../public/locales/en/voice.json';
import enJobs from '@/../public/locales/en/jobs.json';
import enAdventure from '@/../public/locales/en/adventure.json';
import enMiraCards from '@/../public/locales/en/mira-cards.json';

import deCommon from '@/../public/locales/de/common.json';
import deWhiteboard from '@/../public/locales/de/whiteboard.json';
import deBookCreator from '@/../public/locales/de/book-creator.json';
import deSectionCreator from '@/../public/locales/de/section-creator.json';
import deExportStudio from '@/../public/locales/de/export-studio.json';
import deSettings from '@/../public/locales/de/settings.json';
import deLanding from '@/../public/locales/de/landing.json';
import deTranslation from '@/../public/locales/de/translation.json';
import deVoice from '@/../public/locales/de/voice.json';
import deJobs from '@/../public/locales/de/jobs.json';
import deAdventure from '@/../public/locales/de/adventure.json';
import deMiraCards from '@/../public/locales/de/mira-cards.json';

/**
 * Server-side i18n helpers for Server Components.
 *
 * Mirrors the client-side resource shape from `src/lib/i18n/config.ts`:
 * all 10 namespace JSON files are merged into a single flat object per
 * locale, queried via dot-notation keys (`landing.marketing.headline`,
 * `common.dismiss`, etc.).
 *
 * Client components continue to use `useTranslation()` from react-i18next.
 * Server components import `getServerT()` directly — no Provider needed.
 */

import { DEFAULT_LOCALE, isValidLocale, type Locale } from './locale';

export type ServerLocale = Locale;

const RESOURCES: Record<ServerLocale, Record<string, unknown>> = {
  en: {
    ...enCommon, ...enWhiteboard, ...enBookCreator, ...enSectionCreator,
    ...enExportStudio, ...enSettings, ...enLanding, ...enTranslation,
    ...enVoice, ...enJobs, ...enAdventure, ...enMiraCards,
  },
  de: {
    ...deCommon, ...deWhiteboard, ...deBookCreator, ...deSectionCreator,
    ...deExportStudio, ...deSettings, ...deLanding, ...deTranslation,
    ...deVoice, ...deJobs, ...deAdventure, ...deMiraCards,
  },
};

/**
 * Determine the request's locale from the `i18nextLng` cookie (set client-side
 * by react-i18next, or by the proxy in `src/proxy.ts`), falling back to the
 * Accept-Language header. Defaults to `de` (DACH market priority).
 *
 * **Usage:** only for routes WITHOUT a `[locale]` URL segment (sitemap, robots,
 * legacy pages). Marketing pages under `(marketing)/[locale]/...` must instead
 * derive the locale from the URL param and pass it to `getServerT(locale)` —
 * otherwise Google's cache shows the wrong language after cookie drift.
 */
export async function getServerLocale(): Promise<ServerLocale> {
  const cookieStore = await cookies();
  const cookieLng = cookieStore.get('i18nextLng')?.value;
  if (cookieLng?.startsWith('de')) return 'de';
  if (cookieLng?.startsWith('en')) return 'en';

  const headerStore = await headers();
  const acceptLanguage = headerStore.get('accept-language')?.toLowerCase() ?? '';
  if (acceptLanguage.startsWith('de')) return 'de';
  if (acceptLanguage.startsWith('en')) return 'en';

  return DEFAULT_LOCALE;
}

/**
 * Resolve a locale from a Next.js dynamic-route param (e.g. `params.locale`).
 *
 * Intended for `app/(marketing)/[locale]/...` routes. If the param is missing or
 * invalid, the calling page calls `notFound()` itself; this helper only returns
 * `null` in that case.
 */
export function resolveLocaleParam(value: unknown): ServerLocale | null {
  return isValidLocale(value) ? value : null;
}

interface InterpolationParams {
  [key: string]: string | number;
}

function lookup(resources: Record<string, unknown>, key: string): string | undefined {
  const parts = key.split('.');
  let cur: unknown = resources;
  for (const part of parts) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

function interpolate(template: string, params: InterpolationParams): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    const value = params[name];
    return value === undefined ? `{{${name}}}` : String(value);
  });
}

/**
 * Translation function bound to the request's locale.
 *
 * Behavior mirrors react-i18next's `t()`:
 * - missing key → returns `fallback` if provided, else the key itself
 * - non-string value (e.g. nested object) → returns fallback or key
 * - `{{name}}` placeholders interpolated via `params`
 *
 * @example
 *   // From cookie/header (for sitemap, robots, /login):
 *   const t = await getServerT();
 *   // Explicitly for marketing pages with a [locale] URL segment:
 *   const t = await getServerT(localeFromParam);
 */
export type ServerT = {
  (key: string, fallback?: string): string;
  (key: string, params: InterpolationParams, fallback?: string): string;
};

export async function getServerT(localeOverride?: ServerLocale): Promise<ServerT> {
  const locale = localeOverride ?? (await getServerLocale());
  const resources = RESOURCES[locale];

  function t(key: string, fallback?: string): string;
  function t(key: string, params: InterpolationParams, fallback?: string): string;
  function t(
    key: string,
    paramsOrFallback?: string | InterpolationParams,
    fallback?: string,
  ): string {
    const isParams =
      paramsOrFallback !== null &&
      typeof paramsOrFallback === 'object';
    const params = isParams ? paramsOrFallback : undefined;
    const effectiveFallback = isParams ? fallback : (paramsOrFallback as string | undefined);

    const value = lookup(resources, key);
    if (value === undefined) {
      const result = effectiveFallback ?? key;
      return params ? interpolate(result, params) : result;
    }
    return params ? interpolate(value, params) : value;
  }

  return t as ServerT;
}
