'use client';

/**
 * Not Found Page - 404 Error
 *
 * Displays when a page is not found.
 * Uses semantic design tokens and i18n for localization.
 */

import { useTranslation } from 'react-i18next';
import { FileQuestion, Home, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function NotFound() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <div className="flex items-center justify-center min-h-screen bg-background p-4">
      <div className="w-full max-w-lg mx-auto bg-panel shadow-xl rounded-2xl p-8 text-center border border-border">
        {/* 404 Icon */}
        <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-violet-500/10 flex items-center justify-center">
          <FileQuestion className="w-10 h-10 text-violet-500" />
        </div>

        {/* 404 Number */}
        <div className="text-6xl font-bold text-primary mb-2">404</div>

        {/* Title */}
        <h1 className="text-2xl font-bold text-text-primary mb-2">
          {t('errors.notFound.title', 'Seite nicht gefunden')}
        </h1>

        {/* Description */}
        <p className="text-text-secondary mb-8">
          {t(
            'errors.notFound.description',
            'Die gesuchte Seite existiert nicht oder wurde verschoben.'
          )}
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={() => router.back()}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-highlight text-text-primary font-semibold rounded-lg border border-border hover:bg-highlight-hover focus:outline-none focus:ring-2 focus:ring-primary focus:ring-opacity-50 transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('errors.notFound.back', 'Zurück')}
          </button>

          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-primary text-white font-semibold rounded-lg shadow-md hover:bg-primary-hover focus:outline-none focus:ring-2 focus:ring-primary focus:ring-opacity-50 transition-all"
          >
            <Home className="w-4 h-4" />
            {t('errors.notFound.home', 'Zur Startseite')}
          </Link>
        </div>

        {/* Decorative Element */}
        <div className="mt-8 pt-6 border-t border-border">
          <p className="text-sm text-text-muted">
            {t('errors.notFound.hint', 'Tipp: Überprüfe die URL auf Tippfehler.')}
          </p>
        </div>
      </div>
    </div>
  );
}
