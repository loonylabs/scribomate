/**
 * VisualizationContent - Wizard tab content for SectionCreator UnifiedSidepanel
 *
 * Shows collapsible section cards with embedded wizard step panels.
 * Each section has panels for: Beat, Draft, Critique, Rewrite, Summary.
 * Pattern matches the old React Native frontend's VisualizationTab + SectionCard.
 *
 * Features:
 * - Edit/Delete buttons on panels (matching EntityPanelHeader from old frontend)
 * - ContentDialog integration for viewing/editing content
 * - Status colors: Purple (current step), Green (has data), Gray (empty)
 */

'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Music,
  FileEdit,
  Pencil,
  Check,
  ChevronDown,
  ChevronUp,
  ArrowRightCircle,
  AlertCircle,
  Trash2,
  Eye,
  Type,
} from 'lucide-react';
import type { WizardStep, Section, BeatSuggestion, SectionDraft, CritiqueCategoryResult, SectionSummary } from '@/types/ScribomateBookData';
import { cn } from '@/lib/utils';
import { useContentDialog } from '@/lib/hooks/useContentDialog';
import { ContentDialog } from '@/components/shared/ContentDialog';
import { StepIndicator } from '@/components/shared/panels/StepIndicator';
import { IconButton } from '@/components/design-system';
import { RichTooltip } from '@/components/shared/RichTooltip';
import EntityPanelViewMode from '@/components/shared/panels/EntityPanelViewMode';
import { EntityPanelEditMode } from '@/components/shared/panels/EntityPanelEditMode';
import { useEntityPanel } from '@/lib/hooks/useEntityPanel';
import { getEntityFields } from '@/lib/config/entities';
import { useSection } from '@/lib/contexts/SectionContext';
import { logger } from '@/lib/logging';

/* ========== Helper Functions ========== */

/**
 * Calculate word count from text content
 * Splits by whitespace and filters out empty strings
 */
function getWordCount(text: string | undefined | null): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(word => word.length > 0).length;
}

/* ========== Types ========== */

export interface SectionArchiveData {
  beat?: BeatSuggestion;
  draft?: SectionDraft;
  critiqueCategories?: CritiqueCategoryResult[];
  rewrite?: SectionDraft;
  summary?: SectionSummary;
}

/* ========== Props Interface ========== */

export interface VisualizationContentProps {
  sections: Section[];
  selectedSectionId: string | null;
  currentStep: WizardStep;
  onSelectSection: (sectionId: string) => void;
  onJumpToStep: (step: WizardStep) => void;
  getSectionProgress: (sectionId: string) => {
    hasBeat: boolean;
    hasDraft: boolean;
    hasCritique: boolean;
    hasRewrite: boolean; // Still tracked for data, but panel not shown
    hasSummary: boolean;
  };
  getSectionArchive?: (sectionId: string) => SectionArchiveData | undefined;
  // Note: Edit/Delete callbacks are now handled internally via useSection context
  // following the Book Creator pattern (createUpdateFn/createRemoveFn factories)

  /**
   * Auto-fold integration: Which step panel should be expanded in the selected section.
   * When set, this panel will be expanded and all others collapsed.
   * Maps to: 'beat' | 'draft' | 'critique' | 'summary'
   */
  expandedPanelId?: 'beat' | 'draft' | 'critique' | 'summary' | null;

  /**
   * Callback when a panel header is manually toggled.
   * Use this to sync external auto-fold state.
   */
  onTogglePanel?: (panelId: 'beat' | 'draft' | 'critique' | 'summary') => void;

  /**
   * Critique generation callbacks for ContentDialog
   * When provided, enables critique generation from the Editorial Suite
   */
  onGenerateCritique?: () => void;
  isGeneratingCritique?: boolean;

  /**
   * Rewrite callbacks for ContentDialog
   * When provided, enables focused rewrite from critique categories
   */
  onRewriteCategory?: (category: CritiqueCategoryResult) => void;
  rewritingCategoryId?: string | null;

  /**
   * Lifted ContentDialog state from parent (to persist across re-renders)
   * When provided, uses parent's dialog state instead of local state.
   */
  dialogState?: {
    visible: boolean;
    mode: 'read' | 'write';
    title: string;
    content: string;
    entityType: string;
  };
  openContentViewer?: (params: {
    entityType: string;
    fieldKey: string;
    item: Record<string, unknown>;
    mode?: 'read' | 'write';
    title?: string;
  }) => void;
  closeContentViewer?: () => void;
}

/* ========== SectionCard Component ========== */

interface SectionCardProps {
  section: Section;
  index: number;
  isSelected: boolean;
  currentStep: WizardStep;
  progress: {
    hasBeat: boolean;
    hasDraft: boolean;
    hasCritique: boolean;
    hasRewrite: boolean; // Still tracked for data storage, but not shown in UI
    hasSummary: boolean;
  };
  archive?: SectionArchiveData;
  onSelectSection: () => void;
  onJumpToStep: (step: WizardStep) => void;
  // Edit/Delete callbacks (only for selected section)
  onRemoveBeat?: () => void;
  onRemoveDraft?: () => void;
  onUpdateBeat?: (beat: BeatSuggestion) => void;
  onUpdateDraft?: (draft: SectionDraft) => void;
  onViewDraftContent?: () => void;
  // ContentDialog write mode callbacks (from edit mode)
  onOpenDraftContentEditor?: () => void;
  // Auto-fold integration
  expandedPanelIdExternal?: 'beat' | 'draft' | 'critique' | 'summary' | null;
  onTogglePanelExternal?: (panelId: 'beat' | 'draft' | 'critique' | 'summary') => void;
}

function SectionCard({
  section,
  index,
  isSelected,
  currentStep,
  progress,
  archive,
  onSelectSection,
  onJumpToStep,
  onRemoveBeat,
  onRemoveDraft,
  onUpdateBeat,
  onUpdateDraft,
  onViewDraftContent,
  onOpenDraftContentEditor,
  expandedPanelIdExternal,
  onTogglePanelExternal,
}: SectionCardProps) {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(isSelected);

  // Check if external auto-fold control is active
  const isExternallyControlled = expandedPanelIdExternal !== undefined && isSelected;

  // Auto-fold: Track which panel is expanded within this section
  // Only one panel can be open at a time (accordion behavior like BookCreator characters)
  type PanelId = 'beat' | 'draft' | 'critique' | 'summary';
  const [expandedPanelIdInternal, setExpandedPanelIdInternal] = useState<PanelId | null>(null);

  // Compute effective expandedPanelId
  const expandedPanelId = isExternallyControlled ? expandedPanelIdExternal : expandedPanelIdInternal;

  // Toggle panel with auto-fold: clicking expanded panel collapses it,
  // clicking collapsed panel expands it and collapses all others
  const togglePanel = (panelId: PanelId) => {
    if (isExternallyControlled && onTogglePanelExternal) {
      onTogglePanelExternal(panelId);
      return;
    }
    setExpandedPanelIdInternal((prev) => (prev === panelId ? null : panelId));
  };

  // Auto-expand when selected
  useEffect(() => {
    if (isSelected) {
      setIsExpanded(true);
    }
  }, [isSelected]);

  const hasAnyData = progress.hasBeat || progress.hasDraft || progress.hasSummary;

  // Beat edit mode state using useEntityPanel hook
  const beatEntityFields = getEntityFields('beat');
  const {
    editMode: beatEditMode,
    editingItem: editingBeat,
    startEditing: startBeatEditing,
    saveEditedItem: saveBeatEdit,
    cancelEditing: cancelBeatEditing,
    setFieldValue: setBeatFieldValue,
  } = useEntityPanel({
    item: archive?.beat || null,
    onUpdateItem: onUpdateBeat,
    entityType: 'beat',
  });

  return (
    <div
      className={cn(
        'rounded-[2rem] border transition-all duration-500 overflow-hidden shadow-sm hover:shadow-xl',
        isSelected
          ? 'border-violet-500/30 bg-violet-500/[0.02] ring-1 ring-violet-500/10'
          : hasAnyData
          ? 'border-emerald-500/20 bg-emerald-500/[0.01]'
          : 'border-border/40 bg-panel'
      )}
    >
      {/* Section Header */}
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          {/* Left: Section info */}
          <div className="flex items-start gap-4 flex-1 min-w-0 cursor-pointer" onClick={onSelectSection}>
            <div
              className={cn(
                'w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 transition-all duration-500',
                progress.hasSummary
                  ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                  : hasAnyData
                  ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                  : 'bg-highlight border border-border text-text-muted'
              )}
            >
              <BookOpen className="w-6 h-6" strokeWidth={1.5} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted mb-1">
                {t('sectionCreator.section', 'Folio')} {index + 1}
              </p>
              <p
                className={cn(
                  'font-serif font-bold text-lg tracking-tight transition-colors',
                  isSelected ? 'text-violet-500' : 'text-text-primary'
                )}
              >
                {section.name}
              </p>
            </div>
          </div>

          {/* Right: Action buttons */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {/* Jump button */}
            {!isSelected && (
              <RichTooltip content={t('sectionCreator.jumpToSection', 'Jump to section')} size="compact">
                <button
                  type="button"
                  onClick={onSelectSection}
                  className="w-8 h-8 rounded-full bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center transition-all shadow-lg hover:shadow-violet-500/20"
                >
                  <ArrowRightCircle className="w-4 h-4" />
                </button>
              </RichTooltip>
            )}
            {/* Expand/Collapse */}
            <IconButton
              variant="primary"
              size="md"
              rounded="xl"
              onClick={(e) => {
                e.stopPropagation();
                setIsExpanded(!isExpanded);
              }}
            >
              {isExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </IconButton>
          </div>
        </div>

        {/* Status Badges - always visible */}
        {hasAnyData && (
          <div className="flex flex-wrap gap-2 mt-4 pl-16">
            {progress.hasBeat && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full bg-violet-500/5 text-violet-500 border border-violet-500/10">
                <Music className="w-3 h-3" />
                Moment
              </span>
            )}
            {progress.hasDraft && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full bg-violet-500/5 text-violet-500 border border-violet-500/10">
                <FileEdit className="w-3 h-3" />
                Draft
              </span>
            )}
            {progress.hasSummary && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 shadow-lg shadow-emerald-500/5">
                <Check className="w-3 h-3" strokeWidth={3} />
                Finalized
              </span>
            )}
          </div>
        )}
      </div>

      {/* Expanded Content - 4 Steps with vertical line (BookCreator pattern) */}
      {isExpanded && (
        <div className="px-5 pb-5 border-t border-border/10 pt-5 space-y-3">
          {/* Step 1: Beat */}
          <div className="group">
            {/* Step Header - with Edit/Delete buttons like Book Creator */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (expandedPanelId !== 'beat') togglePanel('beat');
                if (!(isSelected && currentStep === 'beats')) onJumpToStep('beats');
              }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { if (expandedPanelId !== 'beat') togglePanel('beat'); } }}
              className="flex items-center gap-4 py-3 px-2 hover:bg-highlight rounded-2xl transition-all duration-300 cursor-pointer"
            >
              <StepIndicator
                stepNumber={1}
                isComplete={!!archive?.beat}
                isActive={isSelected && currentStep === 'beats'}
              />
              <div className="flex items-center gap-3 flex-1">
                <Music className={cn('w-4 h-4', isSelected && currentStep === 'beats' ? 'text-violet-500' : archive?.beat ? 'text-emerald-500' : 'text-text-muted')} strokeWidth={2} />
                <span className={cn('font-serif text-sm font-bold tracking-tight', isSelected && currentStep === 'beats' ? 'text-violet-500' : 'text-text-primary')}>
                  {t('sectionCreator.storyBeats', 'Moments')}
                </span>
              </div>
              {archive?.beat && (
                <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-all duration-300">
                  {/* Edit button - like Book Creator pattern */}
                  {isSelected && !beatEditMode && (
                    <IconButton
                      variant="primary"
                      size="sm"
                      rounded="xl"
                      onClick={(e) => { e.stopPropagation(); startBeatEditing(); }}
                      tooltip={t('common.edit', 'Edit')}
                    >
                      <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </IconButton>
                  )}
                  {/* Delete button */}
                  {isSelected && onRemoveBeat && (
                    <IconButton
                      variant="danger"
                      size="sm"
                      rounded="xl"
                      onClick={(e) => { e.stopPropagation(); onRemoveBeat(); }}
                      tooltip={t('common.delete', 'Delete')}
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </IconButton>
                  )}
                </div>
              )}
              {/* Collapse/Expand button - always visible when has data */}
              {archive?.beat && (
                <IconButton
                  variant="primary"
                  size="md"
                  rounded="full"
                  onClick={(e) => { e.stopPropagation(); togglePanel('beat'); }}
                >
                  {expandedPanelId === 'beat' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </IconButton>
              )}
              {!archive?.beat && !(isSelected && currentStep === 'beats') && (
                <IconButton
                  variant="primary"
                  size="md"
                  rounded="full"
                  onClick={(e) => { e.stopPropagation(); onJumpToStep('beats'); }}
                  className="opacity-0 group-hover:opacity-100"
                >
                  <ArrowRightCircle className="w-4 h-4" />
                </IconButton>
              )}
            </div>

            {/* Step Content - Fields directly visible (Book Creator pattern) */}
            {archive?.beat && expandedPanelId === 'beat' && (
              <div className="mt-1 border-l border-border/40 pl-4" style={{ marginLeft: '1.25rem' }}>
                {beatEditMode && editingBeat ? (
                  <EntityPanelEditMode
                    entityType="beat"
                    entityFields={beatEntityFields}
                    editingItem={editingBeat}
                    onChangeField={setBeatFieldValue}
                    onSave={saveBeatEdit}
                    onCancel={cancelBeatEditing}
                  />
                ) : (
                  <EntityPanelViewMode
                    entityType="beat"
                    entityFields={beatEntityFields}
                    item={archive.beat}
                    isCurrentStep={isSelected && currentStep === 'beats'}
                  />
                )}
              </div>
            )}
          </div>

          {/* Step 2: Draft */}
          <div className="group">
            {/* Step Header */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (expandedPanelId !== 'draft') togglePanel('draft');
                if (!(isSelected && currentStep === 'drafts')) onJumpToStep('drafts');
              }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { if (expandedPanelId !== 'draft') togglePanel('draft'); } }}
              className="flex items-center gap-4 py-3 px-2 hover:bg-highlight rounded-2xl transition-all duration-300 cursor-pointer"
            >
              <StepIndicator
                stepNumber={2}
                isComplete={!!archive?.draft}
                isActive={isSelected && currentStep === 'drafts'}
              />
              <div className="flex items-center gap-3 flex-1">
                <FileEdit className={cn('w-4 h-4', isSelected && currentStep === 'drafts' ? 'text-violet-500' : archive?.draft ? 'text-emerald-500' : 'text-text-muted')} strokeWidth={2} />
                <span className={cn('font-serif text-sm font-bold tracking-tight', isSelected && currentStep === 'drafts' ? 'text-violet-500' : 'text-text-primary')}>
                  {t('sectionCreator.steps.draft.label', 'Draft')}
                </span>
              </div>
              {archive?.draft && (
                <div className="flex items-center gap-1.5">
                  {isSelected && onViewDraftContent && (
                    <IconButton
                      variant="info"
                      size="md"
                      rounded="full"
                      onClick={(e) => { e.stopPropagation(); onViewDraftContent(); }}
                      tooltip={t('contentDialog.viewContent', 'View content')}
                      className="opacity-0 group-hover:opacity-100"
                    >
                      <Eye className="w-4 h-4" strokeWidth={1.5} />
                    </IconButton>
                  )}
                  {isSelected && onOpenDraftContentEditor && (
                    <IconButton
                      variant="primary"
                      size="md"
                      rounded="full"
                      onClick={(e) => { e.stopPropagation(); onOpenDraftContentEditor(); }}
                      tooltip={t('common.edit', 'Edit')}
                      className="opacity-0 group-hover:opacity-100"
                    >
                      <Pencil className="w-4 h-4" strokeWidth={1.5} />
                    </IconButton>
                  )}
                  {isSelected && onRemoveDraft && (
                    <IconButton
                      variant="danger"
                      size="md"
                      rounded="full"
                      onClick={(e) => { e.stopPropagation(); onRemoveDraft(); }}
                      tooltip={t('common.delete', 'Delete')}
                      className="opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                    </IconButton>
                  )}
                  <IconButton
                    variant="primary"
                    size="md"
                    rounded="full"
                    onClick={(e) => { e.stopPropagation(); togglePanel('draft'); }}
                  >
                    {expandedPanelId === 'draft' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </IconButton>
                </div>
              )}
              {!archive?.draft && !(isSelected && currentStep === 'drafts') && (
                <IconButton
                  variant="primary"
                  size="md"
                  rounded="full"
                  onClick={(e) => { e.stopPropagation(); onJumpToStep('drafts'); }}
                  className="opacity-0 group-hover:opacity-100"
                >
                  <ArrowRightCircle className="w-4 h-4" />
                </IconButton>
              )}
            </div>

            {/* Step Content with vertical line */}
            {archive?.draft && expandedPanelId === 'draft' && (
              <div className="mt-1 border-l border-border/40 pl-4 space-y-3 text-sm" style={{ marginLeft: '1.25rem' }}>
                <div>
                  <span className="text-[10px] font-bold tracking-widest uppercase text-text-muted block mb-1">{t('sectionCreator.draft.title', 'Title')}:</span>
                  <p className="text-text-primary font-serif font-bold italic text-lg">{archive.draft.title}</p>
                </div>
                {archive.draft.approach && (
                  <div>
                    <span className="text-[10px] font-bold tracking-widest uppercase text-text-muted block mb-1">{t('sectionCreator.draft.approach', 'Aesthetic')}:</span>
                    <p className="text-text-secondary font-light text-xs italic">{archive.draft.approach}</p>
                  </div>
                )}
                <div className="text-[10px] font-bold tracking-widest uppercase text-text-muted flex items-center gap-3 pt-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Type className="w-3 h-3" />
                    {t('sectionCreator.wordCount', '{{count}} Words', { count: getWordCount(archive.rewrite?.content || archive.draft.content) })}
                  </span>
                  <span className="w-1 h-1 rounded-full bg-border" />
                  <span>{(archive.rewrite?.content || archive.draft.content)?.length || 0} {t('sectionCreator.characters', 'Signs')}</span>
                </div>
              </div>
            )}
          </div>

          {/* Step 3: Summary (Critique is now on-demand via ContentDialog, not shown in sidepanel) */}
          <div className="group">
            {/* Step Header */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (expandedPanelId !== 'summary') togglePanel('summary');
                if (!(isSelected && currentStep === 'summary')) onJumpToStep('summary');
              }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { if (expandedPanelId !== 'summary') togglePanel('summary'); } }}
              className="flex items-center gap-4 py-3 px-2 hover:bg-highlight rounded-2xl transition-all duration-300 cursor-pointer"
            >
              <StepIndicator
                stepNumber={3}
                isComplete={!!archive?.summary}
                isActive={isSelected && currentStep === 'summary'}
              />
              <div className="flex items-center gap-3 flex-1">
                <BookOpen className={cn('w-4 h-4', isSelected && currentStep === 'summary' ? 'text-violet-500' : archive?.summary ? 'text-emerald-500' : 'text-text-muted')} strokeWidth={2} />
                <span className={cn('font-serif text-sm font-bold tracking-tight', isSelected && currentStep === 'summary' ? 'text-violet-500' : 'text-text-primary')}>
                  {t('sectionCreator.steps.summary.label', 'Synthesis')}
                </span>
              </div>
              {archive?.summary ? (
                <IconButton
                  variant="primary"
                  size="md"
                  rounded="full"
                  onClick={(e) => { e.stopPropagation(); togglePanel('summary'); }}
                >
                  {expandedPanelId === 'summary' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </IconButton>
              ) : (
                !(isSelected && currentStep === 'summary') && (
                  <IconButton
                    variant="primary"
                    size="md"
                    rounded="full"
                    onClick={(e) => { e.stopPropagation(); onJumpToStep('summary'); }}
                    className="opacity-0 group-hover:opacity-100"
                  >
                    <ArrowRightCircle className="w-4 h-4" />
                  </IconButton>
                )
              )}
            </div>

            {/* Step Content with vertical line */}
            {archive?.summary && expandedPanelId === 'summary' && (
              <div className="mt-1 border-l border-border/40 pl-4 space-y-3 text-sm" style={{ marginLeft: '1.25rem' }}>
                {archive.summary.characters && archive.summary.characters.length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold tracking-widest uppercase text-text-muted block mb-2">
                      {t('sectionCreator.summary.characters', 'Cast')}:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {archive.summary.characters.map((char, i) => (
                        <span key={i} className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-highlight border border-border text-text-secondary">
                          {char}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {archive.summary.locations && archive.summary.locations.length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold tracking-widest uppercase text-text-muted block mb-2">
                      {t('sectionCreator.summary.locations', 'Site')}:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {archive.summary.locations.map((loc, i) => (
                        <span key={i} className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-highlight border border-border text-text-secondary">
                          {loc}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {archive.summary.timeframe && (
                  <div>
                    <span className="text-[10px] font-bold tracking-widest uppercase text-text-muted block mb-1">{t('sectionCreator.summary.timeframe', 'Epoch')}:</span>
                    <p className="text-text-primary font-light">{archive.summary.timeframe}</p>
                  </div>
                )}
                {archive.summary.mood && (
                  <div>
                    <span className="text-[10px] font-bold tracking-widest uppercase text-text-muted block mb-1">{t('sectionCreator.summary.mood', 'Aura')}:</span>
                    <p className="text-text-primary font-light italic">{archive.summary.mood}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ========== Main Component ========== */

export function VisualizationContent({
  sections,
  selectedSectionId,
  currentStep,
  onSelectSection,
  onJumpToStep,
  getSectionProgress,
  getSectionArchive,
  expandedPanelId: expandedPanelIdExternal,
  onTogglePanel: onTogglePanelExternal,
  onGenerateCritique,
  isGeneratingCritique,
  onRewriteCategory,
  rewritingCategoryId,
  // Lifted dialog state from parent (optional - falls back to local state)
  dialogState: dialogStateProp,
  openContentViewer: openContentViewerProp,
  closeContentViewer: closeContentViewerProp,
}: VisualizationContentProps) {
  const { t } = useTranslation();

  // SectionContext for entity updates (Book Creator pattern)
  const { updateSection } = useSection();

  // ContentDialog state - use lifted state from parent if provided, otherwise local state
  const localDialogState = useContentDialog();
  const dialogState = dialogStateProp ?? localDialogState.dialogState;
  const openContentViewer = openContentViewerProp ?? localDialogState.openContentViewer;
  const closeContentViewer = closeContentViewerProp ?? localDialogState.closeContentViewer;

  // Get current section's archive for ContentDialog
  const currentArchive = selectedSectionId ? getSectionArchive?.(selectedSectionId) : undefined;

  // ========== Factory Functions (Book Creator Pattern) ==========
  // These create update/remove functions that persist to database via SectionContext

  type SectionEntityType = 'beat' | 'draft';

  /**
   * Creates an update function for a section entity type.
   * Updates the entity in the database WITHOUT changing the current step.
   * (Unlike selectBeat/selectDraft which also advance the wizard step)
   */
  const createUpdateFn = useCallback(
    (entityType: SectionEntityType) => {
      return async (updatedItem: BeatSuggestion | SectionDraft) => {
        if (!selectedSectionId) {
          logger.warn('No selected section for update', { context: 'VisualizationContent' });
          return;
        }

        logger.debug(`Updating ${entityType}`, { context: 'VisualizationContent', metadata: { updatedItem } });

        // Map entity type to section field
        const updateField = entityType === 'beat' ? 'selectedBeat' : 'selectedDraft';

        await updateSection(selectedSectionId, {
          [updateField]: updatedItem,
          // Note: Do NOT change currentStep - this is an edit, not a selection
        });
      };
    },
    [selectedSectionId, updateSection]
  );

  /**
   * Creates a remove function for a section entity type.
   * Removes the entity and all downstream data (cascade delete pattern).
   */
  const createRemoveFn = useCallback(
    (entityType: SectionEntityType) => {
      return async () => {
        if (!selectedSectionId) {
          logger.warn('No selected section for remove', { context: 'VisualizationContent' });
          return;
        }

        logger.debug(`Removing ${entityType}`, { context: 'VisualizationContent' });

        if (entityType === 'beat') {
          // Cascade delete: beat removal clears all downstream data
          // Note: Use null instead of undefined - undefined is stripped by JSON.stringify
          await updateSection(selectedSectionId, {
            selectedBeat: null,
            selectedDraft: null,
            critiqueCategories: null,
            rewrite: null,
            summary: null,
            currentStep: 'beats',
          });
        } else if (entityType === 'draft') {
          // Cascade delete: draft removal clears critique and downstream
          // Note: Use null instead of undefined - undefined is stripped by JSON.stringify
          await updateSection(selectedSectionId, {
            selectedDraft: null,
            critiqueCategories: null,
            rewrite: null,
            summary: null,
            currentStep: 'drafts',
          });
        }
      };
    },
    [selectedSectionId, updateSection]
  );

  // Handle save from ContentDialog
  const handleSaveContent = (newContent: string) => {
    if (dialogState.entityType === 'draft' && currentArchive?.draft) {
      const updateDraft = createUpdateFn('draft');
      updateDraft({ ...currentArchive.draft, content: newContent });
    }
    closeContentViewer();
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      {/* Current Step Indicator */}
      <div className="p-5 rounded-[2rem] bg-violet-500/5 border border-violet-500/20 shadow-xl relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/5 blur-3xl rounded-full" />
        <div className="flex items-center gap-4 relative z-10">
          <div className="p-2.5 rounded-2xl bg-violet-500/10 text-violet-500">
            <Music className="w-5 h-5" strokeWidth={1.5} />
          </div>
          <div>
            <span className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted block mb-1">
              Active Phase
            </span>
            <span className="text-lg font-serif font-bold text-text-primary capitalize tracking-tight">
              {currentStep}
            </span>
          </div>
        </div>
      </div>

      {/* Sections List */}
      <div className="space-y-4">
        <h3 className="text-[10px] font-bold tracking-[0.3em] uppercase text-text-muted px-2">
          {t('sectionCreator.sections', 'Manuscript Folios')} ({sections.length})
        </h3>

        {sections.length === 0 ? (
          <div className="p-12 text-center rounded-3xl border-2 border-dashed border-border/20 bg-highlight/30">
            <AlertCircle className="w-12 h-12 mx-auto mb-4 text-text-muted opacity-20" strokeWidth={1} />
            <p className="text-sm text-text-secondary font-light italic">
              {t('sectionCreator.noSections', 'No folios discovered in current world state.')}
            </p>
          </div>
        ) : (
          sections.map((section, index) => {
            const sectionId = section._id || section.name;
            const progress = getSectionProgress(sectionId);
            const archive = getSectionArchive?.(sectionId);
            const isSelected = selectedSectionId === sectionId;

            return (
              <SectionCard
                key={sectionId}
                section={section}
                index={index}
                isSelected={isSelected}
                currentStep={currentStep}
                progress={progress}
                archive={archive}
                onSelectSection={() => onSelectSection(sectionId)}
                onJumpToStep={onJumpToStep}
                // Edit/Delete callbacks using factory functions (Book Creator pattern)
                onRemoveBeat={isSelected ? createRemoveFn('beat') : undefined}
                onRemoveDraft={isSelected ? createRemoveFn('draft') : undefined}
                onUpdateBeat={isSelected ? createUpdateFn('beat') : undefined}
                onViewDraftContent={isSelected && archive?.draft ? () => {
                  openContentViewer({
                    entityType: 'draft',
                    fieldKey: 'content',
                    item: archive.draft as unknown as Record<string, unknown>,
                    mode: 'read',
                    title: archive.draft?.title || t('sectionCreator.draft.title', 'Draft'),
                  });
                } : undefined}
                onOpenDraftContentEditor={isSelected && archive?.draft ? () => {
                  openContentViewer({
                    entityType: 'draft',
                    fieldKey: 'content',
                    item: archive.draft as unknown as Record<string, unknown>,
                    mode: 'write',
                    title: archive.draft?.title || t('sectionCreator.draft.title', 'Draft'),
                  });
                } : undefined}
                onUpdateDraft={isSelected ? createUpdateFn('draft') : undefined}
                // Auto-fold integration - only for selected section
                expandedPanelIdExternal={isSelected ? expandedPanelIdExternal : undefined}
                onTogglePanelExternal={isSelected ? onTogglePanelExternal : undefined}
              />
            );
          })
        )}
      </div>

      {/* ContentDialog for viewing/editing draft content */}
      <ContentDialog
        visible={dialogState.visible}
        mode={dialogState.mode}
        title={dialogState.title}
        content={dialogState.content}
        entityType={dialogState.entityType}
        onClose={closeContentViewer}
        onSave={dialogState.mode === 'write' ? handleSaveContent : undefined}
        features={{
          tts: true,
          textAnalysis: true,
          renderMarkdown: false,
        }}
        critiqueCategories={currentArchive?.critiqueCategories}
        onGenerateCritique={onGenerateCritique}
        isGeneratingCritique={isGeneratingCritique}
        critiqueUseCase="generate-critique"
        onRewriteCategory={onRewriteCategory}
        rewritingCategoryId={rewritingCategoryId}
      />
    </div>
  );
}

export default VisualizationContent;
