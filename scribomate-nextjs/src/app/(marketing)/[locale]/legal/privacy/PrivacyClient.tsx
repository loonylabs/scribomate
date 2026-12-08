'use client';

/**
 * Datenschutzerklärung (privacy policy).
 *
 * Rendered generically from `legal.privacyDoc` in public/locales/<lang>/landing.json.
 * The public repository ships placeholder texts only: the original wording was
 * written by a lawyer for the operator of the live service and is not licensed
 * for reuse. Insert your own, reviewed legal text before running this anywhere.
 */
/*
 * PUBLISH_TRACKING_SECTIONS hides sections flagged `requiresTracking` and table rows
 * flagged `optional` until analytics actually run.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';

const PUBLISH_TRACKING_SECTIONS = false;

interface TableRow {
  cells: string[];
  optional?: boolean;
}

type Block =
  | { type: 'text'; text: string }
  | { type: 'table'; rows: TableRow[] };

interface PrivacySection {
  number: number;
  heading: string;
  blocks: Block[];
  requiresTracking?: boolean;
}

function RecipientTable({ rows }: { rows: TableRow[] }) {
  const visible = rows.filter((r) => PUBLISH_TRACKING_SECTIONS || !r.optional);
  if (visible.length === 0) return null;

  const [header, ...body] = visible;

  return (
    <div className="overflow-x-auto -mx-2 px-2">
      <table className="w-full text-sm border-collapse min-w-[560px]">
        <thead>
          <tr className="border-b-2 border-border">
            {header.cells.map((cell, i) => (
              <th key={i} className="text-left py-3 pr-4 font-semibold text-text-primary align-top">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, i) => (
            <tr key={i} className="border-b border-border/60">
              {row.cells.map((cell, j) => (
                <td key={j} className="py-3 pr-4 text-text-secondary align-top leading-relaxed">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PrivacyClient() {
  const { t } = useTranslation();

  const raw = t('legal.privacyDoc.sections', { returnObjects: true }) as unknown;
  const all: PrivacySection[] = Array.isArray(raw) ? (raw as PrivacySection[]) : [];
  const sections = all.filter((s) => PUBLISH_TRACKING_SECTIONS || !s.requiresTracking);

  return (
    <ScreenLayout>
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-cyan-500/5 blur-[120px] rounded-full animate-pulse" />
      </div>

      <main className="container mx-auto px-6 py-16 max-w-4xl relative z-10">
        <div className="text-center mb-16">
          <h1 className="text-5xl md:text-6xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent mb-4 tracking-tight">
            {t('legal.privacyDoc.title')}
          </h1>
          <div className="h-[2px] w-24 bg-gradient-to-r from-violet-600 to-cyan-500 mx-auto rounded-full" />
        </div>

        <div className="bg-panel p-10 md:p-16 rounded-[2.5rem] border-2 border-border shadow-2xl">
          <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted mb-12">
            {t('legal.privacyDoc.lastUpdated')}
          </p>

          <div className="space-y-14">
            {sections.map((section, displayIndex) => (
              <section key={section.number} className="space-y-5">
                <h2 className="text-2xl font-serif font-bold text-text-primary flex items-baseline gap-4">
                  <span className="text-cyan-600 dark:text-cyan-400 font-light italic whitespace-nowrap">
                    § {displayIndex + 1}
                  </span>
                  <span>{section.heading}</span>
                </h2>
                {section.blocks.map((block, i) =>
                  block.type === 'table' ? (
                    <RecipientTable key={i} rows={block.rows} />
                  ) : (
                    <p key={i} className="text-text-secondary leading-relaxed">
                      {block.text}
                    </p>
                  ),
                )}
              </section>
            ))}
          </div>
        </div>
      </main>
    </ScreenLayout>
  );
}
