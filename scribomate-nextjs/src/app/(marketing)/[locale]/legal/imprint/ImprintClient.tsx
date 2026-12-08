'use client';

/**
 * Impressum (imprint).
 *
 * Rendered generically from `legal.imprintDoc` in public/locales/<lang>/landing.json.
 * The public repository ships placeholder texts only: the original wording was
 * written by a lawyer for the operator of the live service and is not licensed
 * for reuse. Insert your own, reviewed legal text before running this anywhere.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';

interface ImprintSection {
  heading: string;
  lines: string[];
}

export default function ImprintClient() {
  const { t } = useTranslation();

  const raw = t('legal.imprintDoc.sections', { returnObjects: true }) as unknown;
  const sections: ImprintSection[] = Array.isArray(raw) ? (raw as ImprintSection[]) : [];

  return (
    <ScreenLayout>
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-emerald-500/5 blur-[120px] rounded-full animate-pulse" />
      </div>

      <main className="container mx-auto px-6 py-16 max-w-3xl relative z-10">
        <div className="text-center mb-16">
          <h1 className="text-5xl md:text-6xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent mb-4 tracking-tight">
            {t('legal.imprintDoc.title')}
          </h1>
          <div className="h-[2px] w-24 bg-gradient-to-r from-violet-600 to-cyan-500 mx-auto rounded-full" />
        </div>

        <div className="bg-panel p-10 md:p-16 rounded-[2.5rem] border-2 border-border shadow-2xl space-y-12">
          {sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="text-xl font-serif font-bold text-text-primary">
                {section.heading}
              </h2>
              <div className="space-y-1">
                {section.lines.map((line, i) => (
                  <p key={i} className="text-text-secondary leading-relaxed">
                    {line}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </ScreenLayout>
  );
}
