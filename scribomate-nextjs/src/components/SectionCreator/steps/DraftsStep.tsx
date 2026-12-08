'use client';

/**
 * DraftsStep - Second step in Section Creator wizard
 * Generates section drafts based on selected beat
 * Features:
 * - Shows selected beat as context
 * - Simple generate button (no prompt needed)
 * - Glass container styling for results
 * - Pin toggle for draft suggestions
 * - Auto-scroll to results after generation
 * - ContentDialog for full content viewing with text analysis
 */

import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FileEdit, Loader2, Wand2, Pin, Check, Music, Eye, Sparkles } from 'lucide-react';
import { useContentDialog } from '@/lib/hooks/useContentDialog';
import { ContentDialog } from '@/components/shared/ContentDialog';
import { Button } from '@/components/design-system';
import { cn } from '@/lib/utils';
import { ModelSelectorButton } from '@/components/shared/ModelSelectorButton';
import { useAutoScrollToResults } from '@/lib/hooks/useAutoScrollToResults';
import { LoreValidationBadge } from '@/components/shared/LoreValidation/LoreValidationBadge';
import type { BeatSuggestion, SectionDraft } from '@/types/ScribomateBookData';
import type { LoreValidationResult } from '@/types/world-lore.types';

export interface DraftsStepProps {
  suggestions: SectionDraft[];
  selectedDraft: SectionDraft | undefined;
  selectedBeat: BeatSuggestion | undefined;
  onSelectDraft: (draft: SectionDraft) => void;
  onGenerate: () => void;
  isLoading: boolean;
  isPinned: (draftId: string) => boolean;
  onTogglePin: (draftId: string) => void;
  /** WorldLore validation result (optional - shown when available) */
  loreValidation?: LoreValidationResult | null;
  /** Loading state for lore validation */
  isValidatingLore?: boolean;
  /** Callback to expand conflicts panel */
  onShowLoreConflicts?: () => void;
}

export function DraftsStep({
  suggestions,
  selectedDraft,
  selectedBeat,
  onSelectDraft,
  onGenerate,
  isLoading,
  isPinned,
  onTogglePin,
  loreValidation,
  isValidatingLore,
  onShowLoreConflicts,
}: DraftsStepProps) {
  const { t } = useTranslation();
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // ContentDialog hook for viewing full draft content
  const { dialogState, openContentViewer, closeContentViewer } = useContentDialog();

  // Auto-scroll to results after generation
  useAutoScrollToResults({
    scrollContainerRef,
    isLoading,
    hasResults: suggestions.length > 0,
    resultsElementId: 'drafts-results',
    enabled: true,
  });

  return (
    <div ref={scrollContainerRef} className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="p-2.5 rounded-2xl bg-violet-500/10 text-violet-500 border border-violet-500/20">
            <FileEdit className="w-6 h-6" strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
              {t('sectionCreator.drafts.title', 'Manuscript Drafts')}
            </h2>
            <p className="text-sm text-text-secondary font-light">
              {t('sectionCreator.drafts.subtitle', 'Transform rhythmic moments into literary prose')}
            </p>
          </div>
        </div>
        <ModelSelectorButton useCase="generate-drafts" variant="header" />
      </div>

      {/* Selected Beat Context */}
      {selectedBeat && (
        <div className="rounded-3xl bg-violet-500/5 border border-border/40 p-8 shadow-xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/5 blur-3xl rounded-full" />
          <div className="flex items-start gap-4 relative z-10">
            <div className="p-2 rounded-xl bg-highlight border border-border text-violet-500">
              <Music className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <div className="flex-1">
              <h4 className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted mb-2">
                {t('sectionCreator.drafts.selectedBeat', 'Current Moment')}
              </h4>
              <p className="text-xl font-serif font-bold text-text-primary mb-2 tracking-tight">
                {selectedBeat.title}
              </p>
              <p className="text-base text-text-secondary font-light leading-relaxed italic opacity-80">
                {selectedBeat.description}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Generate Button Area */}
      <div className="rounded-3xl bg-highlight p-8 border border-border/40 shadow-xl text-center">
        <Button
          variant="cta"
          size="xl"
          fullWidth
          uppercase
          onClick={onGenerate}
          disabled={isLoading || !selectedBeat}
          isLoading={isLoading}
          className="rounded-2xl"
        >
          {!isLoading && <Wand2 className="w-5 h-5" strokeWidth={2} />}
          {isLoading
            ? t('sectionCreator.drafts.generating', 'Drafting...')
            : t('sectionCreator.drafts.generateButton', 'Synthesize Drafts')}
        </Button>
        {!selectedBeat && (
          <p className="text-[10px] font-bold tracking-widest text-red-500/60 uppercase mt-4">
            {t('sectionCreator.drafts.selectBeatFirst', 'Select a moment to begin drafting')}
          </p>
        )}
      </div>

      {/* Results Section */}
      {suggestions.length > 0 && (
        <div id="drafts-results" className="space-y-6">
          <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted flex items-center gap-3 pl-2">
            <Wand2 className="w-4 h-4" />
            {t('sectionCreator.drafts.resultsTitle', 'Proposed Manuscripts')}
          </h3>

          <div className="grid gap-6">
            {suggestions.map((draft) => {
              const isSelected = selectedDraft?.id === draft.id;
              const pinned = isPinned(draft.id);

              return (
                <div
                  key={draft.id}
                  onClick={() => onSelectDraft(draft)}
                  className={cn(
                    'relative group cursor-pointer',
                    'p-8 rounded-[2rem] border transition-all duration-500',
                    isSelected
                      ? 'border-violet-500/30 bg-violet-500/5 dark:bg-violet-500/10 shadow-2xl'
                      : 'border-border/40 bg-panel hover:border-violet-500/30 shadow-sm hover:shadow-xl'
                  )}
                >
                  {/* Left accent bar */}
                  <div
                    className={cn(
                      'absolute left-0 top-0 bottom-0 w-1 bg-violet-500 rounded-l-[2rem] transition-opacity duration-500',
                      isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    )}
                  />

                  {/* Action Buttons */}
                  <div className="absolute top-5 left-5 z-20 flex items-center gap-2">
                    {/* Pin Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onTogglePin(draft.id);
                      }}
                      className={cn(
                        'p-2 rounded-full border transition-all duration-300',
                        pinned
                          ? 'bg-violet-500/20 border-violet-500/50 text-violet-500 shadow-lg'
                          : 'bg-highlight border-border text-text-muted hover:text-text-primary'
                      )}
                    >
                      <Pin
                        className="w-4 h-4"
                        strokeWidth={pinned ? 2.5 : 1.5}
                      />
                    </button>

                    {/* View Content Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openContentViewer({
                          entityType: 'draft',
                          fieldKey: 'content',
                          item: draft as unknown as Record<string, unknown>,
                          mode: 'read',
                          title: draft.title || t('sectionCreator.drafts.draftTitle', 'Draft'),
                        });
                      }}
                      className="p-2 rounded-full border border-border bg-highlight text-text-muted hover:text-violet-500 hover:border-violet-500/30 transition-all duration-300 shadow-sm"
                    >
                      <Eye className="w-4 h-4" strokeWidth={1.5} />
                    </button>
                  </div>

                  {/* Content */}
                  <div className="relative z-10 pl-12">
                    {/* Title and Selection */}
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <h4 className="text-2xl font-serif font-bold text-text-primary flex-1 tracking-tight">
                        {draft.title}
                      </h4>
                      {isSelected && (
                        <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                          <Check className="w-3.5 h-3.5 text-emerald-500" strokeWidth={3} />
                          <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-500">
                            {t('common.selected', 'Selected')}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Badges Row: Approach + Lore Validation */}
                    <div className="flex flex-wrap items-center gap-2 mb-6">
                      {/* Approach Badge */}
                      {draft.approach && (
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-highlight border border-border text-[10px] font-bold tracking-widest uppercase text-text-muted">
                          <Sparkles className="w-3 h-3" />
                          {draft.approach}
                        </div>
                      )}

                      {/* Lore Validation Badge - shown for selected draft when validation is available */}
                      {isSelected && loreValidation && (
                        <LoreValidationBadge
                          validationResult={loreValidation}
                          onClick={onShowLoreConflicts}
                        />
                      )}

                      {/* Loading indicator for lore validation */}
                      {isSelected && isValidatingLore && (
                        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-violet-500/10 border border-violet-500/20 text-[10px] font-medium text-violet-500">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>{t('loreValidation.validating', 'Checking lore...')}</span>
                        </div>
                      )}
                    </div>

                    {/* Content Preview */}
                    <div className="prose prose-sm dark:prose-invert max-w-none">
                      <div className="text-base text-text-secondary font-light leading-relaxed whitespace-pre-wrap line-clamp-6 font-serif opacity-90">
                        {draft.content}
                      </div>
                      {draft.content.length > 500 && (
                        <p className="text-[10px] font-bold tracking-widest uppercase text-violet-500 mt-4 cursor-pointer hover:underline underline-offset-4 decoration-violet-500/30">
                          {t('sectionCreator.drafts.clickToSeeMore', 'Reveal full manuscript')}
                        </p>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="flex flex-wrap gap-4 mt-8 pt-6 border-t border-border/40">
                      {draft.reflectionFeedback?.overallScore !== undefined && (
                        <div className="flex items-center gap-2 text-[10px] font-bold tracking-widest uppercase text-text-muted bg-highlight px-3 py-1.5 rounded-full border border-border">
                          <span className="opacity-60">{t('sectionCreator.drafts.qualityScore', 'Literary quality')}:</span>
                          <span className="text-emerald-500">{Math.round(draft.reflectionFeedback.overallScore * 100)}%</span>
                        </div>
                      )}
                      {draft.refinementHistory?.iterationCount && (
                        <div className="flex items-center gap-2 text-[10px] font-bold tracking-widest uppercase text-text-muted bg-highlight px-3 py-1.5 rounded-full border border-border">
                          <span className="opacity-60">{t('sectionCreator.drafts.iterations', 'Cycles')}:</span>
                          <span className="text-violet-500">{draft.refinementHistory.iterationCount}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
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
              {t('sectionCreator.drafts.generating', 'Crafting Manuscripts...')}
            </span>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && suggestions.length === 0 && (
        <div className="text-center py-24 px-6 border-2 border-dashed border-border/20 rounded-[2.5rem] bg-highlight/30">
          <FileEdit className="w-16 h-16 text-text-muted mx-auto mb-6 opacity-20" strokeWidth={1} />
          <p className="text-text-secondary font-light italic">
            {t(
              'sectionCreator.drafts.emptyState',
              'Select a structural moment above to initiate the drafting phase.'
            )}
          </p>
        </div>
      )}

      {/* Content Dialog for viewing full draft content */}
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

export default DraftsStep;
