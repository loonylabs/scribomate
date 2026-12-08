'use client';

/**
 * Error Page - Route Segment Error Boundary
 *
 * Catches errors in route segments and displays a user-friendly error page.
 * Uses semantic design tokens and i18n for localization.
 */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, RotateCcw, Home } from 'lucide-react';
import Link from 'next/link';
import { logger } from '@/lib/logging';

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  const { t } = useTranslation();

  useEffect(() => {
    // Log the error to our logging service
    logger.error('Route segment error', {
      context: 'app/error.tsx',
      error: error.message,
      metadata: {
        digest: error.digest,
        stack: error.stack,
      },
    });
  }, [error]);

  return (
    <div className="flex items-center justify-center min-h-screen bg-background p-4">
      <div className="w-full max-w-lg mx-auto bg-panel shadow-xl rounded-2xl p-8 text-center border border-border">
        {/* Error Icon */}
        <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-red-500/10 flex items-center justify-center">
          <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
        </div>

        {/* Title */}
        <h1 className="text-2xl font-bold text-text-primary mb-2">
          {t('errors.general.title', 'Ein Fehler ist aufgetreten')}
        </h1>

        {/* Description */}
        <p className="text-text-secondary mb-6">
          {t(
            'errors.general.description',
            'Das hätte nicht passieren sollen. Wir haben den Fehler protokolliert.'
          )}
        </p>

        {/* Error Details (collapsible) */}
        <details className="text-left mb-6">
          <summary className="cursor-pointer text-sm font-medium text-text-muted hover:text-text-secondary transition-colors">
            {t('errors.general.details', 'Technische Details')}
          </summary>
          <div className="mt-2 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700/50 rounded-lg">
            <pre className="text-xs text-red-700 dark:text-red-300 whitespace-pre-wrap break-all font-mono">
              {error.message}
              {error.digest && `\n\nDigest: ${error.digest}`}
            </pre>
          </div>
        </details>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={reset}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-primary text-white font-semibold rounded-lg shadow-md hover:bg-primary-hover focus:outline-none focus:ring-2 focus:ring-primary focus:ring-opacity-50 transition-all"
          >
            <RotateCcw className="w-4 h-4" />
            {t('errors.general.retry', 'Erneut versuchen')}
          </button>

          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-highlight text-text-primary font-semibold rounded-lg border border-border hover:bg-highlight-hover focus:outline-none focus:ring-2 focus:ring-primary focus:ring-opacity-50 transition-all"
          >
            <Home className="w-4 h-4" />
            {t('errors.general.home', 'Zur Startseite')}
          </Link>
        </div>
      </div>
    </div>
  );
}
