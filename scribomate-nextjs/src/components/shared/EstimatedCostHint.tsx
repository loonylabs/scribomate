'use client';

/**
 * EstimatedCostHint — pre-click credit estimate for one-click pipelines.
 *
 * Renders a small, muted "~N Credits" hint that callers place next to / above
 * the start button so users see a realistic ballpark before kicking off the
 * pipeline. Used by IllustratedBookLite + Adventure + (post-2026-05-26) the
 * Mira-Cards Reader's ExportStudio.
 *
 * The value passed in MUST come from a "realistic" estimator (e.g.
 * `estimateIllustratedBookLiteRealisticCredits` or
 * `estimateAdventureBuildRealisticCredits`), NOT the server-side worst-case
 * reservation — that overstates real cost by 2-3× because every LLM call is
 * padded to `maxTokens`. See the estimator JSDoc for the calibration rationale.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';

interface EstimatedCostHintProps {
  /** Estimated credit cost (already computed by a realistic estimator). */
  credits: number;
  /** UI locale for thousand-separator formatting. */
  locale: 'de' | 'en';
  /** Optional className for layout tweaks. */
  className?: string;
}

export function EstimatedCostHint({ credits, locale, className }: EstimatedCostHintProps) {
  const { t } = useTranslation();
  const formatted = credits.toLocaleString(locale === 'de' ? 'de-DE' : 'en-US');

  return (
    <span
      title={t('cost.tooltip')}
      className={
        className ??
        'font-serif italic text-xs text-text-muted whitespace-nowrap'
      }
    >
      {t('cost.estimate', { credits: formatted })}
    </span>
  );
}
