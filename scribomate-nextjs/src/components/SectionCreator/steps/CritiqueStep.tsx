'use client';

/**
 * CritiqueStep - AI critique of section draft
 * Displays 5 critique categories with scores, issues, and suggestions
 * Allows selection of category to focus on for rewriting
 */

import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageSquare, Pencil, Loader2, Wand2, Pin, Check, AlertCircle, CheckCircle, Eye, Maximize2 } from 'lucide-react';
import { Button } from '@/components/design-system';
import { cn } from '@/lib/utils';
import { ChatInput } from '@/components/shared/ChatInput/ChatInput';
import { ModelSelectorButton } from '@/components/shared/ModelSelectorButton';
import { useAutoScrollToResults } from '@/lib/hooks/useAutoScrollToResults';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { CritiqueCategoryResult, SectionDraft } from '@/types/ScribomateBookData';

interface CritiqueStepProps {
  categories: CritiqueCategoryResult[];
  selectedCategory: CritiqueCategoryResult | undefined;
  currentDraft: SectionDraft | undefined;
  onSelectCategory: (category: CritiqueCategoryResult) => void;
  onCritique: (userPrompt?: string) => void;
  isLoading: boolean;
  isPinned: (categoryId: string) => boolean;
  onTogglePin: (categoryId: string) => void;
  /** Callback to open draft in ContentDialog (full max mode) for rewriting */
  onViewDraft?: () => void;
}

/**
 * Get color classes based on score (1-10)
 * - green: >= 7 (good)
 * - yellow: >= 4 (needs work)
 * - red: < 4 (critical)
 */
const getScoreColor = (score: number): { bg: string; text: string; border: string } => {
  if (score >= 7) {
    return {
      bg: 'bg-green-50 dark:bg-green-900/20',
      text: 'text-green-700 dark:text-green-400',
      border: 'border-green-200 dark:border-green-700',
    };
  }
  if (score >= 4) {
    return {
      bg: 'bg-yellow-50 dark:bg-yellow-900/20',
      text: 'text-yellow-700 dark:text-yellow-400',
      border: 'border-yellow-200 dark:border-yellow-700',
    };
  }
  return {
    bg: 'bg-red-50 dark:bg-red-900/20',
    text: 'text-red-700 dark:text-red-400',
    border: 'border-red-200 dark:border-red-700',
  };
};

/**
 * Get icon based on score
 */
const getScoreIcon = (score: number) => {
  if (score >= 7) {
    return <CheckCircle className="w-5 h-5" />;
  }
  if (score >= 4) {
    return <AlertCircle className="w-5 h-5" />;
  }
  return <AlertCircle className="w-5 h-5" />;
};

export function CritiqueStep({
  categories,
  selectedCategory,
  currentDraft,
  onSelectCategory,
  onCritique,
  isLoading,
  isPinned,
  onTogglePin,
  onViewDraft,
}: CritiqueStepProps) {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState('');
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to results when critique completes
  useAutoScrollToResults({
    scrollContainerRef,
    isLoading,
    hasResults: categories.length > 0,
    resultsElementId: 'critique-results',
    enabled: true,
  });

  const handleCritique = () => {
    onCritique(prompt.trim() || undefined);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-4 mb-2">
            <div className="p-2.5 rounded-2xl bg-violet-500/10 text-violet-500 border border-violet-500/20">
              <MessageSquare className="w-6 h-6" strokeWidth={1.5} />
            </div>
            <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
              {t('sectionCreator.critique.title', 'Editorial Review')}
            </h2>
          </div>
          <p className="text-sm text-text-secondary font-light pl-14">
            {t(
              'sectionCreator.critique.description',
              'Scribo AI evaluates your manuscript across five literary dimensions.'
            )}
          </p>
        </div>
        <ModelSelectorButton useCase="generate-critique" variant="header" />
      </div>

      {/* Current Draft Context */}
      {currentDraft && (
        <div className="p-8 rounded-3xl bg-violet-500/5 border border-border/40 shadow-xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/5 blur-3xl rounded-full" />
          <div className="flex items-start justify-between gap-4 relative z-10">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-highlight border border-border text-text-muted">
                <Pencil className="w-4 h-4" strokeWidth={1.5} />
              </div>
              <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted">
                {t('sectionCreator.critique.currentDraft', 'Active Draft')}
              </h3>
            </div>
            {/* View Full Button */}
            {onViewDraft && (
              <RichTooltip content={t('contentDialog.viewContent', 'View full content')} size="compact">
                <button
                  type="button"
                  onClick={onViewDraft}
                  className="p-2 rounded-full border border-border bg-highlight text-text-muted hover:text-violet-500 hover:border-violet-500/30 transition-all duration-300 shadow-sm"
                >
                  <Eye className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </RichTooltip>
            )}
          </div>
          <p className="mt-4 text-base text-text-secondary font-light leading-relaxed line-clamp-3 italic opacity-80">
            {currentDraft.content}
          </p>
        </div>
      )}

      {/* Prompt Input Area */}
      <div className="rounded-3xl bg-highlight p-8 border border-border/40 shadow-xl">
        <label className="block text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted mb-4">
          {t('sectionCreator.critique.promptLabel', 'Specific Review Focus (Optional)')}
        </label>
        <ChatInput
          value={prompt}
          onChangeText={setPrompt}
          onSubmit={handleCritique}
          placeholder={t(
            'sectionCreator.critique.promptPlaceholder',
            'E.g., "Analyze the emotional depth" or "Check historical tone"'
          )}
          disabled={isLoading || !currentDraft}
          loading={isLoading}
          promptRequired={false}
          variant="bordered"
          submitButtonPosition="inside"
        />
      </div>

      {/* Generate Button */}
      {!isLoading && (
        <Button
          variant="cta"
          size="xl"
          fullWidth
          uppercase
          onClick={handleCritique}
          disabled={!currentDraft}
          className="rounded-2xl"
        >
          <Wand2 className="w-5 h-5" strokeWidth={2} />
          {t('sectionCreator.critique.analyzeButton', 'Commence Analysis')}
        </Button>
      )}

      {/* Loading State */}
      {isLoading && (
        <div className="flex items-center justify-center py-24 border-2 border-dashed border-border/20 rounded-[2.5rem] bg-highlight/10">
          <div className="flex flex-col items-center gap-6">
            <div className="relative">
              <div className="absolute inset-0 bg-violet-500/20 blur-xl rounded-full animate-pulse" />
              <Loader2 className="w-12 h-12 animate-spin text-violet-500 relative z-10" strokeWidth={1.5} />
            </div>
            <span className="text-xs font-bold tracking-[0.3em] uppercase text-text-muted animate-pulse">
              {t('sectionCreator.critique.analyzing', 'Reviewing Folio...')}
            </span>
          </div>
        </div>
      )}

      {/* Critique Results */}
      {categories.length > 0 && (
        <div id="critique-results" className="space-y-6">
          <div className="flex items-center justify-between pl-2">
            <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted">
              {t('sectionCreator.critique.results', 'Findings')}
            </h3>
            {/* Open Full Max Mode Button */}
            {onViewDraft && (
              <button
                type="button"
                onClick={onViewDraft}
                className={cn(
                  'flex items-center gap-2 px-4 py-2 rounded-full border border-border bg-highlight font-bold text-[10px] tracking-widest uppercase text-text-muted hover:text-violet-500 hover:border-violet-500/30 transition-all duration-300 shadow-sm'
                )}
              >
                <Maximize2 className="w-3.5 h-3.5" strokeWidth={2.5} />
                {t('sectionCreator.critique.openRewriteMode', 'Editorial Suite')}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6">
            {categories.map((category) => {
              const colors = getScoreColor(category.score);
              const isSelected = selectedCategory?.id === category.id;
              const pinned = isPinned(category.id);

              return (
                <div
                  key={category.id}
                  className={cn(
                    'relative p-8 cursor-pointer transition-all duration-500 rounded-[2rem] border',
                    'bg-panel shadow-sm hover:shadow-xl',
                    isSelected 
                      ? 'border-violet-500/30 ring-1 ring-violet-500/10' 
                      : 'border-border/40 hover:border-violet-500/30'
                  )}
                  onClick={() => onSelectCategory(category)}
                >
                  {/* Left accent bar */}
                  <div
                    className={cn(
                      'absolute left-0 top-0 bottom-0 w-1 bg-violet-500 rounded-l-[2rem] transition-opacity duration-500',
                      isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    )}
                  />

                  {/* Header with Score */}
                  <div className="flex items-start justify-between gap-4 mb-6">
                    <div className="flex items-center gap-4 flex-1">
                      {/* Score Badge */}
                      <div
                        className={cn(
                          'flex items-center justify-center w-14 h-14 rounded-2xl border-2 font-serif font-bold text-2xl shadow-inner',
                          colors.bg,
                          colors.text,
                          colors.border
                        )}
                      >
                        {category.score}
                      </div>

                      {/* Category Label */}
                      <div>
                        <h4 className="text-xl font-serif font-bold text-text-primary tracking-tight">
                          {category.categoryLabel}
                        </h4>
                      </div>
                    </div>

                    {/* Pin Button */}
                    <RichTooltip content={pinned ? t('common.unpin', 'Unpin') : t('common.pin', 'Pin')} size="compact">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePin(category.id);
                        }}
                        className={cn(
                          'p-2 rounded-full border transition-all duration-300',
                          pinned
                            ? 'bg-violet-500/20 border-violet-500/50 text-violet-500 shadow-lg'
                            : 'bg-highlight border-border text-text-muted hover:text-text-primary'
                        )}
                      >
                        <Pin className="w-4 h-4" strokeWidth={pinned ? 2.5 : 1.5} />
                      </button>
                    </RichTooltip>
                  </div>

                  {/* Explanation */}
                  {category.explanation && (
                    <p className="text-base text-text-primary font-light leading-relaxed mb-6">
                      {category.explanation}
                    </p>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Issues */}
                    {category.issues.length > 0 && (
                      <div className="space-y-4">
                        <h5 className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted pl-2 border-l-2 border-red-500/20">
                          {t('sectionCreator.critique.issues', 'Observations')}
                        </h5>
                        <ul className="space-y-3">
                          {category.issues.map((issue, idx) => (
                            <li key={idx} className="text-sm text-text-secondary font-light flex items-start gap-3">
                              <span className="text-red-500 mt-1.5 w-1 h-1 rounded-full bg-red-500 shrink-0" />
                              <span>{issue}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Suggestions */}
                    {category.suggestions.length > 0 && (
                      <div className="space-y-4">
                        <h5 className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted pl-2 border-l-2 border-emerald-500/20">
                          {t('sectionCreator.critique.suggestions', 'Enhancements')}
                        </h5>
                        <ul className="space-y-3">
                          {category.suggestions.map((suggestion, idx) => (
                            <li key={idx} className="text-sm text-text-secondary font-light flex items-start gap-3">
                              <span className="text-emerald-500 mt-1.5 w-1 h-1 rounded-full bg-emerald-500 shrink-0" />
                              <span>{suggestion}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Selection Indicator */}
                  {isSelected && (
                    <div className="mt-8 pt-6 border-t border-border/40">
                      <div className="flex items-center gap-3 text-xs font-bold tracking-widest uppercase text-violet-500 animate-pulse">
                        <Check className="w-4 h-4" strokeWidth={3} />
                        {t('sectionCreator.critique.selectedForRewrite', 'Targeted for Refinement')}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* No Draft Warning */}
      {!currentDraft && !isLoading && (
        <div className="text-center py-24 px-6 border-2 border-dashed border-border/20 rounded-[2.5rem] bg-highlight/30">
          <AlertCircle className="w-16 h-16 text-text-muted mx-auto mb-6 opacity-20" strokeWidth={1} />
          <p className="text-text-secondary font-light italic">
            {t('sectionCreator.critique.noDraft', 'Initiate a manuscript draft first to enable evaluation.')}
          </p>
        </div>
      )}
    </div>
  );
}

export default CritiqueStep;
