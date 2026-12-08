/**
 * Locale-aware 404 for the marketing zone.
 *
 * Rendered when a route under `(marketing)/[locale]/...` does not exist
 * (e.g. invalid blog slugs, wrong channel names, cross-locale slug
 * mismatches). Routes outside the marketing zone still use the global
 * `app/not-found.tsx`.
 *
 * The locale is determined via `headers()` ('x-locale', set by the proxy) —
 * the `[locale]` URL param is not reliably available in the not-found context.
 */

import { headers } from 'next/headers';
import Link from 'next/link';
import { FileQuestion, Home } from 'lucide-react';
import { DEFAULT_LOCALE, isValidLocale, localizedHref } from '@/lib/i18n/locale';
import { getServerT } from '@/lib/i18n/server';

export default async function MarketingNotFound() {
  const headerStore = await headers();
  const verifiedLocale = headerStore.get('x-locale');
  const locale = isValidLocale(verifiedLocale) ? verifiedLocale : DEFAULT_LOCALE;
  const t = await getServerT(locale);
  const homeHref = localizedHref('/', locale);

  return (
    <div className="flex items-center justify-center min-h-screen bg-background p-4">
      <div className="w-full max-w-lg mx-auto bg-panel shadow-xl rounded-2xl p-8 text-center border border-border">
        <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-violet-500/10 flex items-center justify-center">
          <FileQuestion className="w-10 h-10 text-violet-500" />
        </div>

        <div className="text-6xl font-bold text-primary mb-2">404</div>

        <h1 className="text-2xl font-bold text-text-primary mb-2">
          {t(
            'errors.notFound.title',
            locale === 'de' ? 'Seite nicht gefunden' : 'Page not found',
          )}
        </h1>

        <p className="text-text-secondary mb-8">
          {t(
            'errors.notFound.description',
            locale === 'de'
              ? 'Die gesuchte Seite existiert nicht oder wurde verschoben.'
              : 'The page you’re looking for doesn’t exist or has moved.',
          )}
        </p>

        <Link
          href={homeHref}
          className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-primary text-white font-semibold rounded-lg shadow-md hover:bg-primary-hover focus:outline-none focus:ring-2 focus:ring-primary focus:ring-opacity-50 transition-all"
        >
          <Home className="w-4 h-4" />
          {t(
            'errors.notFound.home',
            locale === 'de' ? 'Zur Startseite' : 'Go to homepage',
          )}
        </Link>

        <div className="mt-8 pt-6 border-t border-border">
          <p className="text-sm text-text-muted">
            {t(
              'errors.notFound.hint',
              locale === 'de'
                ? 'Tipp: Überprüfe die URL auf Tippfehler.'
                : 'Tip: double-check the URL for typos.',
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
