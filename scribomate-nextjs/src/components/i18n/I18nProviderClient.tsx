'use client';

/**
 * Per-request i18next provider for the Marketing zone (`(marketing)/[locale]/...`).
 *
 * Why this exists: the global i18next instance in `src/lib/i18n/config.ts`
 * uses a `LanguageDetector`, which at SSR-time has no access to `document`
 * and falls back to `de`. When a `'use client'` component (FaqClient,
 * PrivacyClient, ImprintClient, TermsClient, GlobalLoginModal, …) is
 * rendered on the server for an EN-URL, it would read DE strings — visible
 * to crawlers AND to first-time visitors as a ~50ms DE-flash before client-
 * hydration switches to the correct locale.
 *
 * This provider sidesteps the singleton: a fresh i18n-instance is created
 * per request with `lng = <URL-locale>` BEFORE the client tree renders,
 * and `<I18nextProvider>` makes that instance the active one for all
 * `useTranslation()` consumers in its subtree. The same instance hydrates
 * on the client (state-passthrough via React-Suspense), eliminating the
 * mismatch.
 *
 * The instance is memoized via `useState` initialState-fn so it isn't
 * re-created on every render. When the URL-locale changes (rare in
 * practice — usually a full page-load), `changeLanguage` syncs.
 */

import { I18nextProvider } from 'react-i18next';
import { useEffect, useState, type ReactNode } from 'react';
import { createI18nInstance } from '@/lib/i18n/createInstance';
import type { Locale } from '@/lib/i18n/locale';

interface Props {
  locale: Locale;
  children: ReactNode;
}

export function I18nProviderClient({ locale, children }: Props) {
  const [instance] = useState(() => createI18nInstance(locale));

  useEffect(() => {
    if (instance.language !== locale) {
      void instance.changeLanguage(locale);
    }
  }, [instance, locale]);

  return <I18nextProvider i18n={instance}>{children}</I18nextProvider>;
}
