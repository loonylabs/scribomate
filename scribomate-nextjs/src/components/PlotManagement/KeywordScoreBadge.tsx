'use client';

import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface Props {
  /** 0-100 opportunity score, or `null` if insufficient data. */
  score: number | null;
  /** 0-100 fraction of platforms that contributed data. */
  confidence: number;
  /** Compact variant hides the number on mobile-first layouts. */
  compact?: boolean;
}

const LOW_CONFIDENCE_THRESHOLD = 33;
const HIGH_SCORE_THRESHOLD = 70;
const MEDIUM_SCORE_THRESHOLD = 40;

/**
 * Traffic-light indicator for an opportunity score.
 *
 * Green ≥ 70  Yellow 40-69  Red < 40  Grey = null.
 * Adds a warning icon when confidence is under 33% — the score exists
 * but rests on data from a single platform.
 */
export const KeywordScoreBadge: React.FC<Props> = ({ score, confidence, compact = false }) => {
  const { t } = useTranslation();

  const dotClass =
    score === null
      ? 'bg-text-muted'
      : score >= HIGH_SCORE_THRESHOLD
        ? 'bg-success'
        : score >= MEDIUM_SCORE_THRESHOLD
          ? 'bg-warning'
          : 'bg-danger';

  const label = score === null ? '—' : String(score);
  const lowConfidence = score !== null && confidence < LOW_CONFIDENCE_THRESHOLD;

  return (
    <div className="flex items-center gap-1.5">
      {lowConfidence && (
        <AlertCircle
          className="w-3.5 h-3.5 text-warning"
          aria-label={t(
            'plotManagement.seoKeywords.lowConfidenceHint',
            'Basis: nur 1 von 3 Datenquellen'
          )}
        />
      )}
      <span
        className={cn('inline-block w-2 h-2 rounded-full flex-shrink-0', dotClass)}
        aria-hidden="true"
      />
      {!compact && (
        <span className="text-xs font-medium text-text-secondary tabular-nums min-w-[1.5rem] text-right">
          {label}
        </span>
      )}
    </div>
  );
};
