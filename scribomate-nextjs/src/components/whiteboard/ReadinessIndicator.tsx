/**
 * ReadinessIndicator Component
 *
 * Displays contextual message and "Extract Ideas" button.
 * Note: The progress bar is now shown in the header via ReadinessScoreBar.
 * Button is disabled when score < 20%, pulses when score >= 80%.
 */

import React from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface ReadinessIndicatorProps {
  score: number; // 0.0 to 1.0
  onExtract: () => void;
  isExtracting?: boolean;
  /** Completely disable the button (e.g., when story is already generated) */
  disabled?: boolean;
  /** Tooltip text explaining why the button is disabled */
  disabledReason?: string;
}

function getContextualMessage(score: number, t: (key: string, fallback: string) => string): string {
  if (score < 0.2) return t('whiteboard.readiness.low', 'Keep brainstorming... explore more ideas');
  if (score < 0.5) return t('whiteboard.readiness.medium', 'You can extract now, or continue exploring');
  if (score < 0.8) return t('whiteboard.readiness.good', 'Good material! Consider extracting soon');
  return t('whiteboard.readiness.excellent', 'Excellent! Ready to generate prompts');
}

export function ReadinessIndicator({
  score,
  onExtract,
  isExtracting = false,
  disabled = false,
  disabledReason,
}: ReadinessIndicatorProps) {
  const { t } = useTranslation();
  const canExtract = score >= 0.2 && !disabled;
  const shouldPulse = score >= 0.8 && !isExtracting && !disabled;

  return (
    <div className="space-y-4">
      {/* Contextual message */}
      <p className="text-sm text-text-muted">
        {getContextualMessage(score, t)}
      </p>

      {/* Extract button - CTA style when usable, subtle when disabled */}
      <button
        data-tour="whiteboard-extract"
        onClick={onExtract}
        disabled={!canExtract || isExtracting}
        title={disabled && disabledReason ? disabledReason : undefined}
        className={cn(
          'w-full px-4 py-2.5 rounded-xl transition-all duration-200',
          'flex items-center justify-center gap-2',
          'border',
          canExtract
            ? 'border-mint-400/50 dark:border-mint-400/30 bg-mint-400/10 dark:bg-mint-400/5 text-mint-700 dark:text-mint-300 hover:bg-mint-400/20 dark:hover:bg-mint-400/15'
            : 'border-border text-text-muted cursor-not-allowed',
          shouldPulse && 'border-mint-400 bg-mint-400/15 animate-pulse-subtle'
        )}
      >
        <Sparkles className="w-4 h-4" />
        <span className="text-sm font-medium">
          {isExtracting
            ? t('whiteboard.extracting', 'Extracting...')
            : t('whiteboard.extractButton', 'Ideen extrahieren')
          }
        </span>
      </button>
    </div>
  );
}

export default ReadinessIndicator;
