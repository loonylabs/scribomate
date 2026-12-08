/**
 * BlurbPanel Component
 *
 * Displays blurb (Klappentext) generation UI in the whiteboard sidepanel.
 * Allows on-demand generation and regeneration of book blurbs.
 *
 * States:
 * - idle: Button "Generieren" anzeigen
 * - loading: Skeleton/Spinner
 * - success: Blurb anzeigen (expandable)
 * - error: Retry Button
 */

import React, { useState } from 'react';
import { BookOpen, Sparkles, RefreshCw, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { BlurbData } from '@/usecases/ai-usecases/whiteboard/generate-blurb.usecase';

interface BlurbPanelProps {
  blurb: BlurbData | null;
  isLoading: boolean;
  error: string | null;
  hasGenerated: boolean;
  onGenerate: () => void;
  onRegenerate: () => void;
  disabled?: boolean;
}

/**
 * Skeleton loader for blurb content
 */
function BlurbSkeleton() {
  const { t } = useTranslation();

  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-4 bg-highlight rounded-full w-3/4" />
      <div className="h-4 bg-highlight rounded-full w-full" />
      <div className="h-4 bg-highlight rounded-full w-5/6" />
      <div className="h-4 bg-highlight rounded-full w-2/3" />
      <div className="flex items-center justify-center pt-4">
        <div className="flex items-center gap-3 text-xs font-bold tracking-[0.2em] uppercase text-primary">
          <Sparkles size={14} className="animate-pulse" />
          <span>{t('whiteboard.blurb.synthesizing')}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Idle state - show generate button
 */
function BlurbIdleState({
  onGenerate,
  disabled,
}: {
  onGenerate: () => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-muted">
        {t('whiteboard.blurb.description', 'Synthesize a literary blurb to visualize your work\'s commercial resonance.')}
      </p>
      <button
        onClick={onGenerate}
        disabled={disabled}
        className={cn(
          'w-full px-4 py-2.5 rounded-xl transition-all duration-200',
          'flex items-center justify-center gap-2',
          'border border-mint-400/50 dark:border-mint-400/30',
          'bg-mint-400/10 dark:bg-mint-400/5',
          'text-mint-700 dark:text-mint-300',
          'hover:bg-mint-400/20 dark:hover:bg-mint-400/15',
          'disabled:opacity-40 disabled:cursor-not-allowed'
        )}
      >
        <Sparkles className="w-4 h-4" />
        <span className="text-sm font-medium">
          {t('whiteboard.blurb.generate', 'Generate Blurb')}
        </span>
      </button>
    </div>
  );
}

/**
 * Error state - show error message and retry button
 */
function BlurbErrorState({
  error,
  onRetry,
}: {
  error: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 p-3 rounded-xl bg-red-500/5 border border-red-500/20">
        <AlertCircle size={16} className="text-red-500 mt-0.5 flex-shrink-0" />
        <p className="text-sm text-red-500 font-medium">
          {error}
        </p>
      </div>
      <button
        onClick={onRetry}
        className={cn(
          'w-full px-4 py-2.5 rounded-xl transition-all duration-200',
          'flex items-center justify-center gap-2',
          'border border-border bg-highlight text-text-muted',
          'hover:text-text-primary hover:bg-highlight-hover'
        )}
      >
        <RefreshCw className="w-4 h-4" />
        <span className="text-sm font-medium">
          {t('whiteboard.blurb.retry', 'Retry')}
        </span>
      </button>
    </div>
  );
}

/**
 * Success state - show blurb content
 */
function BlurbSuccessState({
  blurb,
  onRegenerate,
}: {
  blurb: BlurbData;
  onRegenerate: () => void;
}) {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);

  // Truncate blurb for collapsed view
  const truncatedBlurb = blurb.blurb.length > 200
    ? blurb.blurb.substring(0, 200) + '...'
    : blurb.blurb;

  return (
    <div className="space-y-4">
      {/* Suggested Title */}
      {blurb.suggestedTitle && (
        <div className="p-4 rounded-xl bg-primary/5 border-l-4 border-primary">
          <p className="text-[10px] font-bold text-primary uppercase tracking-wider mb-1">
            {t('whiteboard.blurb.suggestedTitle', 'Working Title')}
          </p>
          <p className="text-lg font-serif font-bold text-text-primary tracking-tight">
            {blurb.suggestedTitle}
          </p>
        </div>
      )}

      {/* Main blurb text */}
      <p className="text-sm text-text-secondary leading-relaxed italic">
        {isExpanded ? blurb.blurb : truncatedBlurb}
      </p>

      {/* Expand/Collapse button */}
      {blurb.blurb.length > 200 && (
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex items-center gap-2 text-xs font-medium text-primary hover:text-primary/80 transition-colors"
        >
          {isExpanded ? (
            <>
              <ChevronUp size={14} />
              {t('whiteboard.blurb.showLess', 'Less')}
            </>
          ) : (
            <>
              <ChevronDown size={14} />
              {t('whiteboard.blurb.showMore', 'More')}
            </>
          )}
        </button>
      )}

      {/* Genre phrase */}
      {blurb.genrePhrase && (
        <p className="text-xs text-text-muted italic border-t border-border/40 pt-3">
          {blurb.genrePhrase}
        </p>
      )}

      {/* Regenerate button */}
      <button
        onClick={onRegenerate}
        className={cn(
          'w-full px-4 py-2.5 rounded-xl transition-all duration-200',
          'flex items-center justify-center gap-2',
          'border border-border bg-highlight text-text-muted',
          'hover:text-text-primary hover:bg-highlight-hover'
        )}
      >
        <RefreshCw className="w-4 h-4" />
        <span className="text-sm font-medium">
          {t('whiteboard.blurb.regenerate', 'Regenerate')}
        </span>
      </button>
    </div>
  );
}

/**
 * BlurbPanel - Main component
 */
export function BlurbPanel({
  blurb,
  isLoading,
  error,
  hasGenerated,
  onGenerate,
  onRegenerate,
  disabled = false,
}: BlurbPanelProps) {
  // Loading state
  if (isLoading) {
    return <BlurbSkeleton />;
  }

  // Error state
  if (error && !blurb) {
    return <BlurbErrorState error={error} onRetry={onGenerate} />;
  }

  // Success state
  if (blurb && hasGenerated) {
    return <BlurbSuccessState blurb={blurb} onRegenerate={onRegenerate} />;
  }

  // Idle state (default)
  return <BlurbIdleState onGenerate={onGenerate} disabled={disabled} />;
}

export default BlurbPanel;
