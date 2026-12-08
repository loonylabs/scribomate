'use client';

/**
 * RewriteStep - Focused rewrite based on selected critique category
 * Shows selected category and allows AI to rewrite with specific focus
 * Features ContentDialog for full content viewing with text analysis
 */

import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageSquare, Pencil, Loader2, Wand2, AlertCircle, CheckCircle, Sparkles, Eye } from 'lucide-react';
import { useContentDialog } from '@/lib/hooks/useContentDialog';
import { ContentDialog } from '@/components/shared/ContentDialog';
import { Button } from '@/components/design-system';
import { cn } from '@/lib/utils';
import { ChatInput } from '@/components/shared/ChatInput/ChatInput';
import { ModelSelectorButton } from '@/components/shared/ModelSelectorButton';
import { useAutoScrollToResults } from '@/lib/hooks/useAutoScrollToResults';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { CritiqueCategoryResult, SectionDraft } from '@/types/ScribomateBookData';

interface RewriteStepProps {
  selectedCategory: CritiqueCategoryResult | undefined;
  currentDraft: SectionDraft | undefined;
  currentRewrite: SectionDraft | undefined;
  onRewriteFocused: (userPrompt?: string) => void;
  isLoading: boolean;
}

/**
 * Get color classes based on score (1-10)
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

export function RewriteStep({
  selectedCategory,
  currentDraft,
  currentRewrite,
  onRewriteFocused,
  isLoading,
}: RewriteStepProps) {
  const { t, i18n } = useTranslation();
  const [prompt, setPrompt] = useState('');
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // ContentDialog hook for viewing full content
  const { dialogState, openContentViewer, closeContentViewer } = useContentDialog();

  // Auto-scroll to results when rewrite completes
  useAutoScrollToResults({
    scrollContainerRef,
    isLoading,
    hasResults: !!currentRewrite,
    resultsElementId: 'rewrite-results',
    enabled: true,
  });

  const handleRewrite = () => {
    onRewriteFocused(prompt.trim() || undefined);
  };

  const canRewrite = selectedCategory && currentDraft;

  return (
    <div ref={scrollContainerRef} className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <Pencil className="w-5 h-5 text-violet-500" />
            <h2 className="text-xl font-bold text-text-primary">
              {t('sectionCreator.rewrite.title', 'Focused Rewrite')}
            </h2>
          </div>
          <p className="text-sm text-text-secondary">
            {t(
              'sectionCreator.rewrite.description',
              'AI rewrites your draft with specific focus on the selected critique category.'
            )}
          </p>
        </div>
        <ModelSelectorButton useCase="generate-rewrite" variant="header" />
      </div>

      {/* Selected Category Display */}
      {selectedCategory && (
        <div className={cn('p-4', 'rounded-xl bg-glass backdrop-blur-md border border-border-subtle')}>
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4 text-violet-500" />
            <h3 className="text-sm font-semibold text-text-secondary">
              {t('sectionCreator.rewrite.focusArea', 'Focus Area')}
            </h3>
          </div>

          {/* Category Header */}
          <div className="flex items-center gap-3 mb-3">
            {/* Score Badge */}
            <div
              className={cn(
                'flex items-center gap-2 px-3 py-2 rounded-lg border',
                getScoreColor(selectedCategory.score).bg,
                getScoreColor(selectedCategory.score).text,
                getScoreColor(selectedCategory.score).border
              )}
            >
              {getScoreIcon(selectedCategory.score)}
              <span className="text-lg font-bold">{selectedCategory.score}/10</span>
            </div>

            {/* Category Label */}
            <h4 className="text-base font-semibold text-text-primary">
              {selectedCategory.categoryLabel}
            </h4>
          </div>

          {/* Issues */}
          {selectedCategory.issues.length > 0 && (
            <div className="mb-3">
              <h5 className="text-xs font-semibold text-text-muted uppercase mb-1">
                {t('sectionCreator.rewrite.issues', 'Issues to Address')}
              </h5>
              <ul className="space-y-1">
                {selectedCategory.issues.map((issue, idx) => (
                  <li key={idx} className="text-sm text-red-700 dark:text-red-400 flex items-start gap-2">
                    <span className="text-red-500 dark:text-red-400 mt-0.5">•</span>
                    <span>{issue}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Suggestions */}
          {selectedCategory.suggestions.length > 0 && (
            <div>
              <h5 className="text-xs font-semibold text-text-muted uppercase mb-1">
                {t('sectionCreator.rewrite.suggestions', 'Improvement Suggestions')}
              </h5>
              <ul className="space-y-1">
                {selectedCategory.suggestions.map((suggestion, idx) => (
                  <li key={idx} className="text-sm text-green-700 dark:text-green-400 flex items-start gap-2">
                    <span className="text-green-500 dark:text-green-400 mt-0.5">•</span>
                    <span>{suggestion}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Current Draft Context */}
      {currentDraft && (
        <div className={cn('p-4', 'rounded-xl bg-glass backdrop-blur-md border border-border-subtle')}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <Pencil className="w-4 h-4 text-text-muted" />
              <h3 className="text-sm font-semibold text-text-secondary">
                {t('sectionCreator.rewrite.originalDraft', 'Original Draft')}
              </h3>
            </div>
            {/* View Button */}
            <RichTooltip content={t('contentDialog.viewContent', 'View full content')} size="compact">
              <button
                type="button"
                onClick={() => openContentViewer({
                  entityType: 'draft',
                  fieldKey: 'content',
                  item: currentDraft as unknown as Record<string, unknown>,
                  mode: 'read',
                  title: currentDraft.title || t('sectionCreator.rewrite.originalDraft', 'Original Draft'),
                })}
                className="p-1.5 rounded-full border border-border bg-transparent hover:bg-highlight-hover hover:border-violet-500/30 transition-all duration-200"
              >
                <Eye className="w-4 h-4 text-violet-500" />
              </button>
            </RichTooltip>
          </div>
          <div className="max-h-48 overflow-y-auto">
            <p className="text-sm text-text-secondary whitespace-pre-wrap">
              {currentDraft.content}
            </p>
          </div>
        </div>
      )}

      {/* Prompt Input */}
      <div className={cn('p-4', 'rounded-xl bg-glass backdrop-blur-md border border-border-subtle')}>
        <label className="block text-sm font-semibold text-text-secondary mb-2">
          {t('sectionCreator.rewrite.promptLabel', 'Additional Instructions (Optional)')}
        </label>
        <ChatInput
          value={prompt}
          onChangeText={setPrompt}
          onSubmit={handleRewrite}
          placeholder={t(
            'sectionCreator.rewrite.promptPlaceholder',
            'E.g., "Keep the same tone" or "Add more descriptive details"'
          )}
          disabled={isLoading || !canRewrite}
          loading={isLoading}
          promptRequired={false}
          variant="bordered"
          submitButtonPosition="inside"
        />
      </div>

      {/* Rewrite Button */}
      {!isLoading && (
        <Button
          variant="gradientPurple"
          size="lg"
          fullWidth
          onClick={handleRewrite}
          disabled={!canRewrite}
          className="rounded-xl"
        >
          <Wand2 className="w-5 h-5" />
          {t('sectionCreator.rewrite.rewriteButton', 'Rewrite with Focus')}
        </Button>
      )}

      {/* Loading State */}
      {isLoading && (
        <div className={cn('p-8 text-center', 'rounded-xl bg-glass backdrop-blur-md border border-border-subtle')}>
          <Loader2 className="w-8 h-8 animate-spin text-violet-500 mx-auto mb-3" />
          <p className="text-sm text-text-secondary">
            {t('sectionCreator.rewrite.rewriting', 'AI is rewriting your draft...')}
          </p>
        </div>
      )}

      {/* Rewrite Result */}
      {currentRewrite && (
        <div id="rewrite-results" className={cn('p-4', 'rounded-xl bg-glass backdrop-blur-md border border-border-subtle')}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400" />
              <h3 className="text-base font-semibold text-text-primary">
                {t('sectionCreator.rewrite.result', 'Improved Draft')}
              </h3>
            </div>
            {/* View Button */}
            <RichTooltip content={t('contentDialog.viewContent', 'View full content')} size="compact">
              <button
                type="button"
                onClick={() => openContentViewer({
                  entityType: 'rewrite',
                  fieldKey: 'content',
                  item: currentRewrite as unknown as Record<string, unknown>,
                  mode: 'read',
                  title: t('sectionCreator.rewrite.result', 'Improved Draft'),
                })}
                className="p-1.5 rounded-full border border-border bg-transparent hover:bg-highlight-hover hover:border-violet-500/30 transition-all duration-200"
              >
                <Eye className="w-4 h-4 text-violet-500" />
              </button>
            </RichTooltip>
          </div>

          {/* Focus Category Badge */}
          {currentRewrite.focusCategory && (
            <div className="mb-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-violet-500/10 rounded-full">
                <Sparkles className="w-3 h-3 text-violet-500" />
                <span className="text-xs font-semibold text-violet-500">
                  {t('sectionCreator.rewrite.focusedOn', 'Focused on')}: {currentRewrite.focusCategory}
                </span>
              </div>
            </div>
          )}

          {/* Rewritten Content */}
          <div className="max-h-96 overflow-y-auto">
            <p className="text-sm text-text-primary whitespace-pre-wrap leading-relaxed">
              {currentRewrite.content}
            </p>
          </div>

          {/* Metadata */}
          <div className="mt-4 pt-4 border-t border-border">
            <div className="flex items-center gap-4 text-xs text-text-muted">
              <span>
                {t('sectionCreator.rewrite.generatedAt', 'Generated')}: {new Date(currentRewrite.generatedAt).toLocaleString(i18n.language)}
              </span>
              {currentRewrite.approach && (
                <span>
                  {t('sectionCreator.rewrite.approach', 'Approach')}: {currentRewrite.approach}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* No Category Selected Warning */}
      {!selectedCategory && !isLoading && (
        <div className={cn('p-6 text-center', 'rounded-xl bg-glass backdrop-blur-md border border-border-subtle')}>
          <AlertCircle className="w-8 h-8 text-yellow-500 mx-auto mb-2" />
          <p className="text-sm text-text-secondary">
            {t('sectionCreator.rewrite.noCategory', 'Please select a critique category first to focus the rewrite.')}
          </p>
        </div>
      )}

      {/* No Draft Warning */}
      {!currentDraft && !isLoading && (
        <div className={cn('p-6 text-center', 'rounded-xl bg-glass backdrop-blur-md border border-border-subtle')}>
          <AlertCircle className="w-8 h-8 text-yellow-500 mx-auto mb-2" />
          <p className="text-sm text-text-secondary">
            {t('sectionCreator.rewrite.noDraft', 'Please create a draft first before rewriting.')}
          </p>
        </div>
      )}

      {/* Content Dialog for viewing full content */}
      <ContentDialog
        visible={dialogState.visible}
        mode={dialogState.mode}
        title={dialogState.title}
        content={dialogState.content}
        entityType={dialogState.entityType}
        onClose={closeContentViewer}
        features={{
          tts: true,
          textAnalysis: true,
          renderMarkdown: false,
        }}
      />
    </div>
  );
}

export default RewriteStep;
