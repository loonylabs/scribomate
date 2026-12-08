/**
 * Locale-aware date formatting via `Intl.DateTimeFormat`.
 *
 * Single source of truth — avoids hard-coded `'de-DE'` locales and
 * inconsistent formats across the codebase. Currently supports
 * 'long' (e.g. "15. März 2026" / "March 15, 2026") and 'short'
 * (e.g. "15.03.2026" / "03/15/2026").
 *
 * @example
 *   formatDate(post.publishedAt, locale)               // 'long'
 *   formatDate(post.updatedAt, locale, 'short')        // 'short'
 *   formatDate(null, locale, 'long', 'No date')        // fallback
 */

import type { Locale } from './locale';

const LOCALE_TAG: Record<Locale, string> = {
  de: 'de-DE',
  en: 'en-US',
};

const LONG_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
};

const SHORT_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
};

export function formatDate(
  value: string | Date | null | undefined,
  locale: Locale,
  style: 'long' | 'short' = 'long',
  fallback = '',
): string {
  if (!value) return fallback;
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return fallback;
  const options = style === 'short' ? SHORT_OPTIONS : LONG_OPTIONS;
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], options).format(date);
}

/**
 * Formats a date + time combination (e.g. for `lastUpdated` banners).
 */
export function formatDateTime(
  value: string | Date | null | undefined,
  locale: Locale,
  fallback = '',
): string {
  if (!value) return fallback;
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
