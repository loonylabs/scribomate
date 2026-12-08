/**
 * StoryIntelligencePanel Component
 *
 * Shows a button to trigger Story Intelligence analysis.
 * When data is available, displays a badge with the overall rating
 * and a RichTooltip with all dimensions + metadata.
 *
 * @since Story Intelligence Feature
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  BarChart2, Loader2, Zap, Flame, Smile, Stars, Timer, Lightbulb,
  Copy, Check, AlertCircle, Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { logger } from '@/lib/logging';
import type { StoryIntelligenceData, StoryIntelligenceDimensions } from '@/shared/types/whiteboard.types';

// ============================================================================
// Types
// ============================================================================

export interface StoryIntelligencePanelProps {
  intelligence: StoryIntelligenceData | null;
  isLoading: boolean;
  hasGenerated: boolean;
  onAnalyze: () => void;
  /** Disable the analyze button (e.g. no conversation yet) */
  disabled?: boolean;
}

// ============================================================================
// Dimension config — label, icon, anchor descriptions for low/high
// ============================================================================

interface DimensionConfig {
  key: keyof StoryIntelligenceDimensions;
  labelDe: string;
  labelEn: string;
  icon: React.ElementType;
  lowDe: string;
  highDe: string;
  lowEn: string;
  highEn: string;
}

const DIMENSION_CONFIG: DimensionConfig[] = [
  {
    key: 'tension',
    labelDe: 'Spannung', labelEn: 'Tension',
    icon: Zap,
    lowDe: 'ruhig', highDe: 'atemlos',
    lowEn: 'calm', highEn: 'breathless',
  },
  {
    key: 'depth',
    labelDe: 'Tiefe', labelEn: 'Depth',
    icon: Lightbulb,
    lowDe: 'leicht', highDe: 'vielschichtig',
    lowEn: 'light', highEn: 'layered',
  },
  {
    key: 'humor',
    labelDe: 'Humor', labelEn: 'Humor',
    icon: Smile,
    lowDe: 'ernst', highDe: 'komödiantisch',
    lowEn: 'serious', highEn: 'comedic',
  },
  {
    key: 'fantasy',
    labelDe: 'Fantasie', labelEn: 'Fantasy',
    icon: Stars,
    lowDe: 'realistisch', highDe: 'surreal',
    lowEn: 'realistic', highEn: 'surreal',
  },
  {
    key: 'pace',
    labelDe: 'Tempo', labelEn: 'Pace',
    icon: Timer,
    lowDe: 'meditativ', highDe: 'rasant',
    lowEn: 'meditative', highEn: 'fast-paced',
  },
  {
    key: 'moralExplicitness',
    labelDe: 'Moral', labelEn: 'Moral',
    icon: Flame,
    lowDe: 'implizit', highDe: 'didaktisch',
    lowEn: 'implicit', highEn: 'didactic',
  },
];

const STAGE_LABEL: Record<string, { de: string; en: string }> = {
  brainstorming: { de: 'Brainstorming', en: 'Brainstorming' },
  concept: { de: 'Brainstorming + Konzept', en: 'Brainstorming + Concept' },
  'full-story': { de: 'Vollständige Story', en: 'Full Story' },
};

// ============================================================================
// Dot bar renderer (1-5 filled dots)
// ============================================================================

function DotBar({ value, max = 5 }: { value: number; max?: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {Array.from({ length: max }).map((_, i) => (
        <span
          key={i}
          className={cn(
            'w-1.5 h-1.5 rounded-full',
            i < value ? 'bg-violet-500' : 'bg-border'
          )}
        />
      ))}
    </span>
  );
}

// ============================================================================
// Tooltip content
// ============================================================================

export function IntelligenceTooltipContent({ data, isEn }: { data: StoryIntelligenceData; isEn: boolean }) {
  const stageLabel = STAGE_LABEL[data.evaluatedAtStage]?.[isEn ? 'en' : 'de'] ?? data.evaluatedAtStage;
  const hasFeedback = !!(data.critique?.trim() || data.improvementSuggestion?.trim());

  return (
    <div className="space-y-3 w-full">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col">
          <span className="font-semibold text-text-primary text-xs">{data.genre}</span>
          <span className="text-[10px] text-text-muted">{data.ageGroup}</span>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-base font-bold text-violet-500 leading-none">{data.overallRating}<span className="text-[10px] font-normal text-text-muted">/10</span></span>
          <span className="text-[9px] text-text-muted uppercase tracking-wider">{isEn ? 'Rating' : 'Bewertung'}</span>
        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-border/60" />

      {/* Dimensions */}
      <div className="space-y-1.5">
        {DIMENSION_CONFIG.map((dim) => {
          const value = data.dimensions[dim.key];
          const label = isEn ? dim.labelEn : dim.labelDe;
          const lowLabel = isEn ? dim.lowEn : dim.lowDe;
          const highLabel = isEn ? dim.highEn : dim.highDe;
          const Icon = dim.icon;

          return (
            <div key={dim.key} className="flex items-center gap-2">
              <Icon className="w-3 h-3 text-text-muted shrink-0" />
              <span className="text-[10px] text-text-secondary w-14 shrink-0">{label}</span>
              <span className="text-[9px] text-text-muted w-12 text-right shrink-0">{lowLabel}</span>
              <DotBar value={value} />
              <span className="text-[9px] text-text-muted w-12 shrink-0">{highLabel}</span>
            </div>
          );
        })}
      </div>

      {/* Critique + Improvement */}
      {hasFeedback && (
        <div className="border-t border-border/60 pt-2 space-y-2">
          {data.critique?.trim() && (
            <div className="flex items-start gap-1.5">
              <AlertCircle className="w-3 h-3 text-amber-500 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-[9px] text-text-muted uppercase tracking-wider mb-0.5">
                  {isEn ? 'Critique' : 'Kritik'}
                </div>
                <p className="text-[11px] text-text-secondary leading-snug">
                  {data.critique}
                </p>
              </div>
            </div>
          )}
          {data.improvementSuggestion?.trim() && (
            <div className="flex items-start gap-1.5">
              <Sparkles className="w-3 h-3 text-violet-500 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-[9px] text-text-muted uppercase tracking-wider mb-0.5">
                  {isEn ? 'Improvement' : 'Verbesserungsvorschlag'}
                </div>
                <p className="text-[11px] text-text-secondary leading-snug">
                  {data.improvementSuggestion}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stage badge */}
      <div className="border-t border-border/60 pt-2">
        <span className="text-[9px] text-text-muted uppercase tracking-wider">
          {isEn ? 'Evaluated at:' : 'Bewertet nach:'}{' '}
          <span className="text-text-secondary normal-case font-medium">{stageLabel}</span>
        </span>
      </div>
    </div>
  );
}

/**
 * Build the clipboard text for critique + improvement suggestion.
 * Returns null when neither field has content.
 */
function buildFeedbackClipboardText(data: StoryIntelligenceData, isEn: boolean): string | null {
  const critique = data.critique?.trim();
  const improvement = data.improvementSuggestion?.trim();
  if (!critique && !improvement) return null;

  const critiqueLabel = isEn ? 'Critique' : 'Kritik';
  const improvementLabel = isEn ? 'Improvement suggestion' : 'Verbesserungsvorschlag';

  const parts: string[] = [];
  if (critique) parts.push(`${critiqueLabel}: ${critique}`);
  if (improvement) parts.push(`${improvementLabel}: ${improvement}`);
  return parts.join('\n\n');
}

// ============================================================================
// Main component
// ============================================================================

export function StoryIntelligencePanel({
  intelligence,
  isLoading,
  hasGenerated,
  onAnalyze,
  disabled = false,
}: StoryIntelligencePanelProps) {
  const { i18n } = useTranslation();
  const isEn = i18n.language === 'en';
  const [copySuccess, setCopySuccess] = React.useState(false);

  const feedbackText = intelligence ? buildFeedbackClipboardText(intelligence, isEn) : null;

  const handleCopyFeedback = async () => {
    if (!feedbackText) return;
    try {
      await navigator.clipboard.writeText(feedbackText);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch (error) {
      logger.error('Copy feedback failed', {
        context: 'StoryIntelligencePanel',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  if (hasGenerated && intelligence) {
    // Badge mode: show rating + tooltip
    return (
      <div className="flex items-center gap-2">
        <RichTooltip
          content={<IntelligenceTooltipContent data={intelligence} isEn={isEn} />}
          position="top"
          className="w-72 max-w-72"
          triggerClassName="flex-1"
        >
          <button className={cn(
            'flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border transition-all duration-200',
            'border-violet-500/30 bg-violet-500/5',
            'hover:bg-violet-500/10 hover:border-violet-500/50',
            'text-violet-500/80 hover:text-violet-500',
          )}>
            <BarChart2 className="w-3.5 h-3.5 shrink-0" />
            <span className="text-xs font-medium">{intelligence.genre}</span>
            <span className="ml-auto text-xs font-bold">{intelligence.overallRating}<span className="text-[10px] font-normal opacity-60">/10</span></span>
          </button>
        </RichTooltip>

        {/* Copy critique + improvement to clipboard */}
        {feedbackText && (
          <button
            onClick={handleCopyFeedback}
            title={
              copySuccess
                ? (isEn ? 'Copied!' : 'Kopiert!')
                : (isEn ? 'Copy critique & suggestion' : 'Kritik & Vorschlag kopieren')
            }
            className={cn(
              'p-2 rounded-xl border transition-all duration-200',
              copySuccess
                ? 'border-mint-500/40 text-mint-500 bg-mint-500/10'
                : 'border-border text-text-muted hover:text-text-primary hover:bg-highlight hover:border-border',
            )}
          >
            {copySuccess
              ? <Check className="w-3.5 h-3.5" />
              : <Copy className="w-3.5 h-3.5" />
            }
          </button>
        )}

        {/* Re-analyze button */}
        <button
          onClick={onAnalyze}
          disabled={isLoading || disabled}
          title={isEn ? 'Re-analyze' : 'Neu analysieren'}
          className={cn(
            'p-2 rounded-xl border border-border transition-all duration-200',
            'text-text-muted hover:text-text-primary hover:bg-highlight hover:border-border',
            'disabled:opacity-40 disabled:cursor-not-allowed',
          )}
        >
          {isLoading
            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
            : <BarChart2 className="w-3.5 h-3.5" />
          }
        </button>
      </div>
    );
  }

  // Default: analyze button
  return (
    <button
      onClick={onAnalyze}
      disabled={isLoading || disabled}
      className={cn(
        'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border transition-all duration-200',
        'border-border text-text-muted',
        'hover:border-accent-violet/40 hover:text-accent-violet hover:bg-accent-violet/5',
        'disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-border disabled:hover:text-text-muted disabled:hover:bg-transparent',
        'text-xs font-medium',
      )}
    >
      {isLoading ? (
        <>
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{isEn ? 'Analyzing…' : 'Analysiere…'}</span>
        </>
      ) : (
        <>
          <BarChart2 className="w-3.5 h-3.5" />
          <span>{isEn ? 'Analyze Story' : 'Story auswerten'}</span>
        </>
      )}
    </button>
  );
}

export default StoryIntelligencePanel;
