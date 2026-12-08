import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ENABLED_LOCALES, isValidLocale } from '@/lib/i18n/locale';
import { I18nProviderClient } from '@/components/i18n/I18nProviderClient';

/**
 * Marketing locale layout — wraps all SSG/SSR-rendered marketing pages
 * with a URL-based locale param.
 *
 * Responsible for:
 *   1. Param validation — `'de'` or `'en'`, otherwise 404.
 *   2. Per-request i18next provider with `lng = <URL locale>`. This is the
 *      only reliable way to render `'use client'` components on the SERVER
 *      in the right language. Without this provider the global i18next
 *      singleton would fall back to `fallbackLng: 'de'` during SSR (no
 *      cookie/document on the server) — a user on `/en/faq` would see DE text
 *      until hydration.
 *
 * Cookie sync happens in `src/proxy.ts` (source of truth: URL prefix).
 *
 * Static generation: pre-render the served locales at build time.
 */
export function generateStaticParams() {
  // Pre-render only the languages that are served. English is switched off
  // (`ENABLED_LOCALES`); its routes are redirected by the proxy via 307 to the
  // German counterpart — pre-rendered pages for them would be dead weight.
  return ENABLED_LOCALES.map((locale) => ({ locale }));
}

interface Props {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

export default async function MarketingLocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }
  return <I18nProviderClient locale={locale}>{children}</I18nProviderClient>;
}
