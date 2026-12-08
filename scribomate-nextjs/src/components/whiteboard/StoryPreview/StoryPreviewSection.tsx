/**
 * StoryPreviewSection Component
 *
 * Full story preview section for the Extract Prompts screen.
 * Includes:
 * - StoryCard visualization
 * - Blurb display
 * - Readiness feedback
 * - Export buttons (PNG download)
 * - Regenerate option
 */

'use client';

import React, { useRef } from 'react';
import { RefreshCw, Download, CheckCircle, AlertTriangle, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { StoryCard } from './StoryCard';
import type { StoryPreviewData } from '@/usecases/ai-usecases/whiteboard/generate-story-preview.usecase';

// ============================================================================
// TYPES
// ============================================================================

interface StoryPreviewSectionProps {
  preview: StoryPreviewData | null;
  isLoading: boolean;
  error: string | null;
  onRegenerate: () => void;
  onExportPng?: () => void;
  bookNameUpdated?: boolean;
  newBookName?: string | null;
}

// ============================================================================
// SKELETON LOADER
// ============================================================================

function StoryPreviewSkeleton() {
  return (
    <div className="space-y-8 animate-pulse">
      {/* Title skeleton */}
      <div className="h-10 bg-highlight rounded-full w-2/3 mx-auto" />

      {/* Card skeleton */}
      <div className="p-8 rounded-[2rem] bg-panel border border-border/40">
        <div className="space-y-6">
          <div className="flex justify-center">
            <div className="h-32 w-48 bg-highlight rounded-2xl" />
          </div>
          <div className="flex justify-center gap-6">
            <div className="h-24 w-32 bg-highlight rounded-2xl" />
            <div className="h-24 w-32 bg-highlight rounded-2xl" />
            <div className="h-24 w-32 bg-highlight rounded-2xl" />
          </div>
          <div className="h-20 bg-highlight rounded-xl w-3/4 mx-auto" />
        </div>
      </div>

      {/* Blurb skeleton */}
      <div className="p-6 rounded-3xl bg-highlight/30 border border-border/20 space-y-3">
        <div className="h-4 bg-highlight rounded-full w-full" />
        <div className="h-4 bg-highlight rounded-full w-5/6" />
        <div className="h-4 bg-highlight rounded-full w-4/5" />
        <div className="h-4 bg-highlight rounded-full w-3/4" />
      </div>

      {/* Loading indicator */}
      <div className="flex items-center justify-center gap-3 text-violet-500">
        <Sparkles size={20} className="animate-pulse" />
        <span className="text-xs font-bold tracking-[0.2em] uppercase">Synthesizing Preview...</span>
      </div>
    </div>
  );
}

// ============================================================================
// ERROR STATE
// ============================================================================

interface ErrorStateProps {
  error: string;
  onRetry: () => void;
}

function ErrorState({ error, onRetry }: ErrorStateProps) {
  const { t } = useTranslation();

  return (
    <div className="p-8 rounded-[2rem] bg-red-500/5 border border-red-500/20 space-y-6 text-center">
      <div className="inline-flex p-3 rounded-full bg-red-500/10 text-red-500 mb-2">
        <AlertTriangle size={24} />
      </div>
      <div>
        <h4 className="text-xl font-serif font-bold text-red-500 mb-2">
          {t('whiteboard.storyPreview.error.title', 'Synthesis Failed')}
        </h4>
        <p className="text-sm text-text-secondary font-light">{error}</p>
      </div>
      <button
        onClick={onRetry}
        className={cn(
          'px-6 py-3 rounded-xl font-bold text-xs tracking-widest uppercase transition-all',
          'bg-highlight border border-border text-text-muted hover:text-text-primary hover:border-red-500/30'
        )}
      >
        <div className="flex items-center gap-2">
          <RefreshCw size={14} />
          {t('whiteboard.storyPreview.retry', 'Retry')}
        </div>
      </button>
    </div>
  );
}

// ============================================================================
// BLURB DISPLAY
// ============================================================================

interface BlurbDisplayProps {
  blurb: StoryPreviewData['blurb'];
}

function BlurbDisplay({ blurb }: BlurbDisplayProps) {
  const { t } = useTranslation();

  return (
    <div className="p-8 rounded-[2rem] bg-panel border border-border/40 shadow-xl space-y-6">
      <h4 className="flex items-center gap-3 text-xs font-bold text-text-muted uppercase tracking-[0.2em]">
        <span className="text-xl">📖</span> {t('whiteboard.storyPreview.blurb.title', 'Narrative Blurb')}
      </h4>

      {/* Hook highlight */}
      {blurb.hook && (
        <div className="p-5 rounded-2xl bg-violet-500/5 border-l-4 border-violet-500">
          <p className="text-base font-serif font-bold text-text-primary italic">
            "{blurb.hook}"
          </p>
        </div>
      )}

      {/* Full blurb */}
      <p className="text-text-secondary font-light leading-relaxed whitespace-pre-wrap text-lg">
        {blurb.full}
      </p>

      {/* Central question */}
      {blurb.centralQuestion && (
        <div className="border-t border-border/40 pt-6">
          <p className="text-sm text-text-muted font-bold tracking-wider uppercase mb-2">The Central Question</p>
          <p className="text-base text-text-primary italic font-serif">
            {blurb.centralQuestion}
          </p>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// READINESS FEEDBACK
// ============================================================================

interface ReadinessFeedbackProps {
  feedback: StoryPreviewData['readinessFeedback'];
}

function ReadinessFeedback({ feedback }: ReadinessFeedbackProps) {
  const { t } = useTranslation();

  const topicLabels: Record<string, string> = {
    characters: t('whiteboard.storyPreview.topics.characters', 'Charaktere'),
    plot: t('whiteboard.storyPreview.topics.plot', 'Handlung'),
    setting: t('whiteboard.storyPreview.topics.setting', 'Setting'),
    audience: t('whiteboard.storyPreview.topics.audience', 'Zielgruppe'),
    conflict: t('whiteboard.storyPreview.topics.conflict', 'Konflikt'),
    tone: t('whiteboard.storyPreview.topics.tone', 'Ton/Stimmung'),
  };

  return (
    <div className={cn(
      'p-6 rounded-3xl border transition-all duration-500',
      feedback.isReady
        ? 'bg-emerald-500/5 border-emerald-500/20'
        : 'bg-amber-500/5 border-amber-500/20'
    )}>
      <div className="flex items-start gap-4">
        {feedback.isReady ? (
          <div className="p-2 rounded-full bg-emerald-500/10 text-emerald-500">
            <CheckCircle size={24} strokeWidth={2} />
          </div>
        ) : (
          <div className="p-2 rounded-full bg-amber-500/10 text-amber-500">
            <AlertTriangle size={24} strokeWidth={2} />
          </div>
        )}
        <div className="flex-1">
          <h4 className={cn(
            'font-serif font-bold text-lg mb-2',
            feedback.isReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
          )}>
            {feedback.isReady
              ? t('whiteboard.storyPreview.feedback.ready', 'Ready for Creation')
              : t('whiteboard.storyPreview.feedback.notReady', 'Refinement Recommended')
            }
          </h4>
          <p className={cn(
            'text-sm font-light leading-relaxed',
            feedback.isReady ? 'text-emerald-700/80 dark:text-emerald-300/80' : 'text-amber-700/80 dark:text-amber-300/80'
          )}>
            {feedback.message}
          </p>
          {!feedback.isReady && feedback.suggestedTopic && (
            <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20">
              <span className="text-[10px] font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                Suggestion: Deepen {topicLabels[feedback.suggestedTopic] || feedback.suggestedTopic}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export function StoryPreviewSection({
  preview,
  isLoading,
  error,
  onRegenerate,
  onExportPng,
  bookNameUpdated,
  newBookName,
}: StoryPreviewSectionProps) {
  const { t } = useTranslation();
  const cardRef = useRef<HTMLDivElement>(null);

  // Loading state
  if (isLoading) {
    return <StoryPreviewSkeleton />;
  }

  // Error state
  if (error && !preview) {
    return <ErrorState error={error} onRetry={onRegenerate} />;
  }

  // No preview yet
  if (!preview) {
    return null;
  }

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Book name updated notification */}
      {bookNameUpdated && newBookName && (
        <div className="p-4 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center gap-3">
          <Sparkles className="text-violet-500" size={20} />
          <p className="text-sm text-text-primary">
            {t('whiteboard.storyPreview.titleUpdated', 'Title Updated:')} <strong className="font-serif text-violet-500">"{newBookName}"</strong>
          </p>
        </div>
      )}

      {/* Story Card */}
      <div ref={cardRef} className="transform hover:scale-[1.01] transition-transform duration-500">
        <StoryCard
          data={preview.storyCard}
          title={preview.suggestedTitle}
        />
      </div>

      {/* Blurb */}
      <BlurbDisplay blurb={preview.blurb} />

      {/* Readiness Feedback */}
      <ReadinessFeedback feedback={preview.readinessFeedback} />

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-4 justify-center pt-4">
        {/* Export PNG */}
        {onExportPng && (
          <button
            onClick={onExportPng}
            className={cn(
              'flex items-center gap-3 px-6 py-3 rounded-2xl transition-all',
              'bg-highlight border border-border hover:bg-surface hover:border-text-muted hover:shadow-lg',
              'text-text-secondary font-bold text-[10px] tracking-[0.2em] uppercase'
            )}
          >
            <Download size={16} strokeWidth={2} />
            {t('whiteboard.storyPreview.export', 'Export Card')}
          </button>
        )}

        {/* Regenerate */}
        <button
          onClick={onRegenerate}
          className={cn(
            'flex items-center gap-3 px-6 py-3 rounded-2xl transition-all',
            'bg-highlight border border-border hover:bg-surface hover:border-violet-500/50 hover:text-violet-500 hover:shadow-lg',
            'text-text-secondary font-bold text-[10px] tracking-[0.2em] uppercase'
          )}
        >
          <RefreshCw size={16} strokeWidth={2} />
          {t('whiteboard.storyPreview.regenerate', 'Regenerate')}
        </button>
      </div>
    </div>
  );
}

export default StoryPreviewSection;
