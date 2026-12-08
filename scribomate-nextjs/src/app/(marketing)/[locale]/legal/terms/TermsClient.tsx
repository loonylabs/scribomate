'use client';

/**
 * Allgemeine Geschäftsbedingungen (terms).
 *
 * Rendered generically from `legal.termsDoc` in public/locales/<lang>/landing.json.
 * The public repository ships placeholder texts only: the original wording was
 * written by a lawyer for the operator of the live service and is not licensed
 * for reuse. Insert your own, reviewed legal text before running this anywhere.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';

interface TermsSection {
  number: number;
  heading: string;
  paragraphs: string[];
}

export default function TermsClient() {
  const { t } = useTranslation();

  const sections = t('legal.termsDoc.sections', { returnObjects: true }) as unknown;
  const footerLines = t('legal.termsDoc.footerLines', { returnObjects: true }) as unknown;

  // i18next returns the key itself when a namespace has not loaded yet; guard
  // so a loading race renders nothing rather than the literal key string.
  const list: TermsSection[] = Array.isArray(sections) ? (sections as TermsSection[]) : [];
  const footer: string[] = Array.isArray(footerLines) ? (footerLines as string[]) : [];

  return (
    <ScreenLayout>
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
      </div>

      <main className="container mx-auto px-6 py-16 max-w-4xl relative z-10">
        <div className="text-center mb-16">
          <h1 className="text-5xl md:text-6xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent mb-3 tracking-tight">
            {t('legal.termsDoc.title')}
          </h1>
          <p className="text-text-secondary text-lg mb-4">{t('legal.termsDoc.subtitle')}</p>
          <div className="h-[2px] w-24 bg-gradient-to-r from-violet-600 to-cyan-500 mx-auto rounded-full" />
        </div>

        <div className="bg-panel p-10 md:p-16 rounded-[2.5rem] border-2 border-border shadow-2xl">
          {/* No version banner here on purpose: the document carries its own
              date in the footer below. The shared `lastUpdatedStatic` key spans
              three documents with different dates and contradicted it. */}
          <div className="space-y-14">
            {list.map((section) => (
              <section key={section.number} className="space-y-5">
                <h2 className="text-2xl font-serif font-bold text-text-primary flex items-baseline gap-4">
                  <span className="text-violet-500 font-light italic whitespace-nowrap">
                    § {section.number}
                  </span>
                  <span>{section.heading}</span>
                </h2>
                {section.paragraphs.map((paragraph, index) => (
                  <p
                    key={index}
                    className="text-text-secondary leading-relaxed"
                  >
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
          </div>

          {footer.length > 0 && (
            <div className="mt-16 pt-8 border-t border-border space-y-1 text-sm text-text-muted">
              {footer.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          )}
        </div>
      </main>
    </ScreenLayout>
  );
}
