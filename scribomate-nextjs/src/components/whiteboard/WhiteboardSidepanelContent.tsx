/**
 * WhiteboardSidepanelContent Component
 *
 * The content for UnifiedSidepanel's custom renderer.
 * Does NOT include tab header - that comes from UnifiedSidepanel.
 *
 * Section 1: Book Creator Path (Readiness + Extract)
 * Section 2: Story erstellen — three AutoPilot modes based on readiness
 * Section 3: Blurb Preview
 * Privacy Controls
 */

import React from 'react';
import {
  CheckCircle2, Circle, Trash2, RefreshCw, ChevronDown,
  Smile, GraduationCap, BookOpen, FileText, Loader2, FileOutput,
  Sparkles, Eye, MessageCircle, AlertTriangle,
} from 'lucide-react';
import { StoryIntelligencePanel } from './StoryIntelligencePanel';
import type { StoryIntelligenceData } from '@/shared/types/whiteboard.types';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import { ReadinessIndicator } from './ReadinessIndicator';
import { BlurbPanel } from './BlurbPanel';
import { BookType } from '@/shared/config/book-types.config';
import type { BlurbData } from '@/usecases/ai-usecases/whiteboard/generate-blurb.usecase';
import { cn } from '@/lib/utils';
import { ConceptDetailDialog } from './WhiteboardStoryFlow';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { WhiteboardStoryState } from '@/shared/types/whiteboard.types';
import type { AgentProgressState } from '@/lib/hooks/agent/useBookPipeline';
import type { PipelineMode } from './BookPipelineConfigModal';
import { ViewModeToggle, type WhiteboardViewMode } from './ViewModeToggle';

// Compact book type config for inline badge
const BOOK_TYPE_BADGE_CONFIG: Record<BookType, { icon: React.ElementType; color: string; bg: string }> = {
  [BookType.ChildrensBook]: { icon: Smile, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-100 dark:bg-amber-900/40' },
  [BookType.YoungAdult]: { icon: GraduationCap, color: 'text-purple-600 dark:text-purple-400', bg: 'bg-purple-100 dark:bg-purple-900/40' },
  [BookType.Novel]: { icon: BookOpen, color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-100 dark:bg-blue-900/40' },
};


export interface WhiteboardSidepanelContentProps {
  // Book type (displayed at top for context)
  bookType?: BookType | null;
  bookLanguage?: 'de' | 'en';

  // Readiness
  readinessScore: number;
  userMessageCount?: number;
  onExtract: () => void;
  isExtracting?: boolean;
  isAdmin?: boolean;

  // Blurb generation (optional - for story preview)
  blurb?: BlurbData | null;
  isBlurbLoading?: boolean;
  blurbError?: string | null;
  hasBlurbGenerated?: boolean;
  onGenerateBlurb?: () => void;
  onRegenerateBlurb?: () => void;

  // Privacy controls
  onDeleteConversation: () => void;
  onStartOver: () => void;
  isDeleting?: boolean;

  // Whiteboard Story state (for complete detection — loaded from book_data on mount)
  whiteboardStory?: WhiteboardStoryState;

  // Export navigation (shown when story is complete)
  onGoToExport?: () => void;

  // Feature locking: prevent conflicts between extraction and story generation
  /** True when prompts have been extracted (locks story generation) */
  hasExtractedPrompts?: boolean;

  // AutoPilot entry points — open modal in the respective mode
  onOpenDialogConfig?: () => void;
  onOpenFullConfig?: () => void;
  onOpenStoryOnlyConfig?: () => void;

  // Book Pipeline (AI Auto-Pilot) — progress display
  bookPipeline?: {
    isRunning: boolean;
    progress: AgentProgressState | null;
    mode?: PipelineMode;
  };
  /** Retry just the section-writing phase (concept already exists). */
  onRetrySectionsOnly?: () => void;
  /** Discard partial state and start over from scratch (opens config modal). */
  onRestartFromScratch?: () => void;
  /**
   * True when `book_data.book.whiteboardStoryConfig.generatedAt` is set —
   * i.e. a concept has been written to the book. Drives the
   * sections-only-retry CTA visibility on failed pipelines.
   *
   * Caller (page.tsx) computes this once and passes it down. Do NOT use
   * `whiteboardStory.concept` as a substitute: that's only set when
   * `whiteboardStory.status === 'complete'` (= sections also written), so
   * for a failed-after-concept pipeline it's `undefined` and the retry CTA
   * never renders.
   */
  hasGeneratedConcept?: boolean;

  // Story Intelligence
  storyIntelligence?: StoryIntelligenceData | null;
  isIntelligenceLoading?: boolean;
  hasIntelligenceGenerated?: boolean;
  onAnalyzeIntelligence?: () => void;

  // Concept editing (rename entities)
  /** Book ID — required for the concept rename endpoint. */
  bookId?: string | null;
  /** Called after a successful rename so the parent can re-fetch book_data + sections. */
  onWhiteboardStoryReload?: () => Promise<void> | void;

  // View-mode toggle (only rendered when story is complete; controls the left
  // column on the conversation page: Reader (default) ↔ Chat).
  viewMode?: WhiteboardViewMode;
  onViewModeChange?: (next: WhiteboardViewMode) => void;
}

interface EditorialSectionProps {
  stepNumber?: number;
  isComplete?: boolean;
  showAsNext?: boolean;
  title: string;
  children: React.ReactNode;
  defaultExpanded?: boolean;
}

/**
 * Editorial Section - Mockup-style section with vertical line
 */
function EditorialSection({ stepNumber, isComplete, showAsNext, title, children, defaultExpanded = true }: EditorialSectionProps) {
  const [isExpanded, setIsExpanded] = React.useState(defaultExpanded);
  const hasBadge = stepNumber !== undefined || isComplete || showAsNext;

  return (
    <section>
      {/* Header Row */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between mb-4 group cursor-pointer"
      >
        <div className="flex items-center gap-3">
          {hasBadge && (
            <div className={cn(
              'w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold transition-all duration-300',
              isComplete
                ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                : showAsNext
                  ? 'bg-highlight border border-border text-text-muted'
                  : 'bg-highlight border border-border text-text-muted group-hover:border-primary/50'
            )}>
              {isComplete ? (
                <CheckCircle2 size={12} strokeWidth={2.5} />
              ) : showAsNext ? (
                <Circle size={10} strokeWidth={1.5} className="opacity-50" />
              ) : (
                <span className="font-sans leading-none">{stepNumber}</span>
              )}
            </div>
          )}
          <h2 className={cn(
            'font-serif text-lg font-medium transition-colors tracking-tight',
            isExpanded
              ? 'text-text-primary'
              : 'text-text-muted group-hover:text-text-secondary'
          )}>
            {title}
          </h2>
        </div>
        <ChevronDown
          size={16}
          className={cn(
            'text-text-muted transition-transform duration-300',
            isExpanded && 'rotate-180'
          )}
        />
      </button>

      {/* Content with vertical line */}
      {isExpanded && (
        <div className="pl-8 border-l border-border ml-2.5 space-y-4">
          {children}
        </div>
      )}
    </section>
  );
}

type ProgressStepStatus = 'pending' | 'active' | 'done';

interface PipelineProgressIndicatorProps {
  hasConversation: boolean;
  whiteboardStory?: WhiteboardStoryState;
  bookPipeline?: WhiteboardSidepanelContentProps['bookPipeline'];
  onRetrySectionsOnly?: () => void;
  onRestartFromScratch?: () => void;
  hasGeneratedConcept?: boolean;
}

function PipelineProgressIndicator({ hasConversation, whiteboardStory, bookPipeline, onRetrySectionsOnly, onRestartFromScratch, hasGeneratedConcept }: PipelineProgressIndicatorProps) {
  const { t } = useTranslation();
  const isRunning = bookPipeline?.isRunning ?? false;
  const progress = bookPipeline?.progress;
  const mode = bookPipeline?.mode ?? 'full';
  const currentPhase = progress?.currentPhase;
  const subPhase = progress?.subPhase;
  const subPhaseProgress = progress?.subPhaseProgress;

  const conversationStatus: ProgressStepStatus = (() => {
    if (isRunning) {
      if (mode === 'story-only') return 'done';
      if (currentPhase === 'init') return 'pending';
      if (currentPhase === 'story' && subPhase === 'conversation') return 'active';
      return 'done';
    }
    return hasConversation ? 'done' : 'pending';
  })();

  const conceptStatus: ProgressStepStatus = (() => {
    if (isRunning) {
      if (mode === 'dialog-only') return 'pending';
      if (currentPhase === 'init') return 'pending';
      if (currentPhase === 'story' && subPhase === 'conversation') return 'pending';
      if (currentPhase === 'story' && subPhase === 'extracting-concept') return 'active';
      if (currentPhase === 'section-writing' || currentPhase === 'done') return 'done';
      return 'pending';
    }
    return whiteboardStory?.concept ? 'done' : 'pending';
  })();

  const sectionsStatus: ProgressStepStatus = (() => {
    if (isRunning) {
      if (mode === 'dialog-only') return 'pending';
      if (currentPhase === 'section-writing') return 'active';
      if (currentPhase === 'done') return 'done';
      return 'pending';
    }
    return (whiteboardStory?.generatedSections?.length ?? 0) > 0 ? 'done' : 'pending';
  })();

  const sectionsCount = whiteboardStory?.generatedSections?.length ?? 0;
  const hasSubPhaseCounter = sectionsStatus === 'active' && subPhaseProgress && subPhaseProgress.total > 0;

  const steps: Array<{ key: string; label: string; status: ProgressStepStatus; counter?: string }> = [
    {
      key: 'conversation',
      label: t('whiteboard.progress.conversation', 'KI-Gespräch'),
      status: conversationStatus,
    },
    {
      key: 'concept',
      label: t('whiteboard.progress.concept', 'Konzept'),
      status: conceptStatus,
    },
    {
      key: 'sections',
      label: t('whiteboard.progress.sections', 'Abschnitte'),
      status: sectionsStatus,
      counter: hasSubPhaseCounter
        ? `${subPhaseProgress!.current}/${subPhaseProgress!.total}`
        : sectionsStatus === 'done' && sectionsCount > 0
          ? `${sectionsCount}`
          : undefined,
    },
  ];

  // Error state — pipeline ended in failure (resumed via useBookPipeline's
  // recent-failure window). Show phase-name + error message + two CTAs:
  //   1. "Erneut versuchen" → sections-only retry (concept already paid)
  //      Only offered if concept is present (saves credits + time).
  //   2. "Von vorne starten" → full restart (opens config modal)
  const isErrored = progress?.status === 'ERROR';
  const erroredPhase = isErrored ? progress?.currentPhase : undefined;
  const errorMessage =
    isErrored && erroredPhase
      ? progress?.phaseResults?.[erroredPhase]?.error
      : undefined;
  // Sections-only retry only makes sense when a concept exists in book_data.
  // `hasGeneratedConcept` reads `whiteboardStoryConfig.generatedAt` directly
  // from `book_data` — the only reliable source. (`whiteboardStory.concept`
  // would NOT work: it's `undefined` whenever sections are missing, which is
  // the exact case we want to retry. See WhiteboardSidepanelContentProps doc.)
  const canRetrySectionsOnly = isErrored && Boolean(hasGeneratedConcept);

  return (
    <div className="space-y-2">
      <span className="text-[10px] font-bold uppercase tracking-widest text-text-muted">
        {t('whiteboard.progress.title', 'Fortschritt')}
      </span>
      {isErrored && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {t('whiteboard.pipeline.failed.title', 'Story-Erstellung fehlgeschlagen')}
              </p>
              <p className="text-[11px] text-text-muted mt-0.5">
                {t('whiteboard.pipeline.failed.atPhase', 'Bei Phase: {{phase}}', {
                  phase: t(`whiteboard.pipeline.phaseNames.${erroredPhase ?? 'init'}`, erroredPhase ?? 'init'),
                })}
              </p>
              {errorMessage && (
                <p className="text-[11px] text-text-secondary mt-1 break-words font-mono">
                  {errorMessage}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            {canRetrySectionsOnly && onRetrySectionsOnly && (
              <Button
                variant="cta"
                size="sm"
                onClick={onRetrySectionsOnly}
                className="w-full"
              >
                <RefreshCw className="w-3 h-3 mr-2" />
                {t('whiteboard.pipeline.failed.retrySections', 'Abschnitte erneut erstellen')}
              </Button>
            )}
            {onRestartFromScratch && (
              <Button
                variant={canRetrySectionsOnly ? 'secondary' : 'cta'}
                size="sm"
                onClick={onRestartFromScratch}
                className="w-full"
              >
                {t('whiteboard.pipeline.failed.restart', 'Von vorne beginnen')}
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="space-y-1.5">
        {steps.map((step) => (
          <div
            key={step.key}
            className={cn(
              'flex items-center gap-2 text-sm',
              step.status === 'done' && 'text-mint-500',
              step.status === 'active' && 'text-text-primary',
              step.status === 'pending' && 'text-text-muted',
            )}
          >
            {step.status === 'done' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : step.status === 'active' ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Circle className="w-4 h-4 shrink-0 opacity-40" />
            )}
            <span>{step.label}</span>
            {step.counter && (
              <span className="ml-auto text-text-muted tabular-nums text-xs">{step.counter}</span>
            )}
          </div>
        ))}
      </div>
      {isRunning && progress && (
        <div className="w-full bg-highlight rounded-full h-1.5 overflow-hidden mt-1">
          <div
            className="h-full bg-gradient-to-r from-cyan-500 to-violet-500 rounded-full transition-all duration-500"
            style={{ width: `${progress.progressPercent}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function WhiteboardSidepanelContent({
  bookType,
  bookLanguage,
  readinessScore,
  userMessageCount = 0,
  onExtract,
  isExtracting = false,
  isAdmin = false,
  blurb,
  isBlurbLoading = false,
  blurbError,
  hasBlurbGenerated = false,
  onGenerateBlurb,
  onRegenerateBlurb,
  onDeleteConversation,
  onStartOver,
  isDeleting = false,
  whiteboardStory,
  onGoToExport,
  hasExtractedPrompts = false,
  onOpenDialogConfig,
  onOpenFullConfig,
  onOpenStoryOnlyConfig,
  bookPipeline,
  storyIntelligence,
  isIntelligenceLoading = false,
  hasIntelligenceGenerated = false,
  onAnalyzeIntelligence,
  bookId,
  onWhiteboardStoryReload,
  onRetrySectionsOnly,
  onRestartFromScratch,
  hasGeneratedConcept,
  viewMode,
  onViewModeChange,
}: WhiteboardSidepanelContentProps) {
  const { t } = useTranslation();
  const [showConceptDetail, setShowConceptDetail] = React.useState(false);

  // A story counts as "complete" only when we have actual story content.
  // Do NOT fall back to bookPipeline.progress.status — that stays at 'COMPLETED'
  // in-memory after a dialog-only pipeline run and would flip this gate on even
  // though no concept/sections exist yet. See useAgentProgress.ts (state persists
  // until unmount) and whiteboardStoryPhase.ts (only full/story-only produce content).
  const hasCompletedStory =
    whiteboardStory?.status === 'complete'
    && !!whiteboardStory.concept
    && !!whiteboardStory.generatedSections?.length;

  // Extract button: disabled when story is complete
  const isExtractDisabled = hasCompletedStory;
  const extractDisabledReason = hasCompletedStory
    ? t('whiteboard.locked.storyComplete', 'Du hast bereits eine Whiteboard Story erstellt. Nutze das Export Studio.')
    : undefined;

  // Initial-state buttons (no conversation yet): only locked by extraction conflicts
  const isInitialStoryDisabled = hasExtractedPrompts || isExtracting;
  // "Story erstellen" button (has-conversation state): additionally gated by readiness + message count
  const storyGateOpen = readinessScore >= 0.30 && userMessageCount >= 3;
  const isStoryDisabled = hasExtractedPrompts || isExtracting || !storyGateOpen;
  const storyDisabledReason = hasExtractedPrompts
    ? t('whiteboard.locked.promptsExtracted', 'Du hast Prompts extrahiert. Nutze den Book Creator für mehr Kontrolle.')
    : undefined;

  // Has conversation (readinessScore > 0 means AI conversation was run or user chatted)
  const hasConversation = readinessScore > 0;

  return (
    // pb-16 keeps the last footer button clear of the mobile
    // ExportStudioBottomSheet peek button (~36px). When the sheet is
    // expanded to its teaser snap, that overlap is expected. Desktop
    // keeps the original p-6 inset.
    <div className="px-6 pt-6 pb-16 lg:pb-6 space-y-8 flex flex-col min-h-full">
      {/* View-mode toggle — only when story is complete. Controls the left
          column on the conversation page (Reader default ↔ Chat). */}
      {hasCompletedStory && viewMode && onViewModeChange && (
        <ViewModeToggle
          value={viewMode}
          onChange={onViewModeChange}
          readerLabel={t('whiteboard.viewToggle.reader', 'Story lesen')}
          chatLabel={t('whiteboard.viewToggle.chat', 'Chat')}
        />
      )}

      {/* Compact Book Type Badge */}
      {bookType && BOOK_TYPE_BADGE_CONFIG[bookType] && (() => {
        const config = BOOK_TYPE_BADGE_CONFIG[bookType];
        const Icon = config.icon;
        return (
          <div className={cn(
            'flex items-center gap-3 px-4 py-3 rounded-2xl border border-border/40 shadow-sm',
            config.bg
          )}>
            <div className="p-2 rounded-xl bg-white/10">
              <Icon size={16} className={config.color} />
            </div>
            <span className={cn('text-sm font-serif font-bold tracking-tight', config.color)}>
              {t(`bookType.types.${bookType}`, bookType)}
            </span>
            {bookLanguage && (
              <span className="ml-auto px-2 py-0.5 text-[10px] font-bold uppercase rounded-full bg-highlight border border-border text-text-muted tracking-widest">
                {bookLanguage}
              </span>
            )}
          </div>
        );
      })()}

      {/* 1. Book Creator Path — Extract ideas as prompts (admin-only; hidden once story is complete) */}
      {!hasCompletedStory && isAdmin && <EditorialSection
        stepNumber={1}
        isComplete={readinessScore >= 0.5}
        title={t('whiteboard.readiness.title', 'Buch erstellen')}
      >
        <p className="text-sm text-text-muted mb-3">
          {t('whiteboard.readiness.subtitle', 'Generiere Prompts für den Book Creator')}
        </p>
        <ReadinessIndicator
          score={readinessScore}
          onExtract={onExtract}
          isExtracting={isExtracting}
          disabled={isExtractDisabled}
          disabledReason={extractDisabledReason}
        />
      </EditorialSection>}

      {/* 2. Story Generation via AutoPilot */}
      {(onOpenDialogConfig || onOpenFullConfig || onOpenStoryOnlyConfig) && (
        <EditorialSection
          stepNumber={isAdmin ? 2 : undefined}
          isComplete={hasCompletedStory}
          title={t('whiteboard.story.sectionTitle', 'Story erstellen')}
          defaultExpanded={true}
        >
          {/* CTA Section — state-dependent */}
          {bookPipeline?.isRunning ? (
            /* Pipeline running — minimal header only, progress shown below */
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-accent-violet animate-pulse" />
              <span className="text-sm font-semibold text-text-primary">
                AI Auto-Pilot
              </span>
            </div>
          ) : hasCompletedStory ? (
            /* Story complete — Export CTA */
            <div className="space-y-3">
              <p className="text-sm text-text-secondary">
                {t(
                  'whiteboard.story.completeDescription',
                  'Deine Geschichte ist fertig! Exportiere sie jetzt als PDF oder füge Illustrationen hinzu.'
                )}
              </p>
              {onGoToExport && (
                <Button
                  variant="cta"
                  size="md"
                  onClick={onGoToExport}
                  className="w-full"
                >
                  <FileOutput className="w-4 h-4 mr-2" />
                  {t('whiteboard.story.goToExport', 'Exportieren & Veröffentlichen')}
                </Button>
              )}
              {(whiteboardStory?.concept || onOpenStoryOnlyConfig) && (
                <div className="flex gap-2">
                  {whiteboardStory?.concept && (
                    <button
                      onClick={() => setShowConceptDetail(true)}
                      className={cn(
                        'flex-1 px-4 py-2.5 rounded-xl transition-all duration-200',
                        'flex items-center justify-center gap-2',
                        'border border-accent-violet/30 dark:border-accent-violet/20',
                        'bg-accent-violet/5 dark:bg-accent-violet/5',
                        'text-accent-violet/70 dark:text-accent-violet/60',
                        'hover:bg-accent-violet/10 dark:hover:bg-accent-violet/10',
                        'hover:text-accent-violet dark:hover:text-accent-violet'
                      )}
                    >
                      <Eye className="w-4 h-4" />
                      <span className="text-sm font-medium">
                        {t('whiteboard.story.viewAndEditConcept', 'Story-Konzept ansehen & bearbeiten')}
                      </span>
                    </button>
                  )}
                  {onOpenStoryOnlyConfig && (
                    <RichTooltip content={t('whiteboard.story.regenerateStory', 'Story neu erstellen')} size="compact">
                      <button
                        onClick={onOpenStoryOnlyConfig}
                        aria-label={t('whiteboard.story.regenerateStory', 'Story neu erstellen')}
                        className={cn(
                          'w-10 h-10 rounded-xl transition-all duration-200',
                          'flex items-center justify-center',
                          'border border-accent-violet/30 dark:border-accent-violet/20',
                          'bg-accent-violet/5 dark:bg-accent-violet/5',
                          'text-accent-violet/70 dark:text-accent-violet/60',
                          'hover:bg-accent-violet/10 dark:hover:bg-accent-violet/10',
                          'hover:text-accent-violet dark:hover:text-accent-violet'
                        )}
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    </RichTooltip>
                  )}
                </div>
              )}
              {isAdmin && (
                <div className="hidden lg:block">
                  {onAnalyzeIntelligence && (
                    <StoryIntelligencePanel
                      intelligence={storyIntelligence ?? null}
                      isLoading={isIntelligenceLoading}
                      hasGenerated={hasIntelligenceGenerated}
                      onAnalyze={onAnalyzeIntelligence}
                      disabled={false}
                    />
                  )}
                </div>
              )}
            </div>
          ) : hasConversation ? (
            /* Has conversation but no story — story-only CTA; admin also gets full restart */
            <div className="space-y-3">
              <p className="text-sm text-text-muted">
                {readinessScore >= 0.45
                  ? t('whiteboard.story.subtitleConversationHigh', 'Deine Idee ist solide ausgearbeitet — die KI setzt sie jetzt eng um. Guter Zeitpunkt zum Starten.')
                  : readinessScore >= 0.35
                    ? t('whiteboard.story.subtitleConversationMedium', 'Gute Grundlage! Noch etwas weiterbrainstormen und die KI setzt deine Idee sehr konkret um — oder direkt loslegen.')
                    : readinessScore >= 0.30
                      ? t('whiteboard.story.subtitleConversationLow', 'Noch wenig Material – du kannst jetzt starten, aber je mehr du noch erzählst, desto konkreter setzt die KI deine Idee um.')
                      : t('whiteboard.story.subtitleConversationTooLow', 'Noch zu wenig Material – erzähl mehr von deiner Idee, damit die KI sie richtig umsetzen kann.')}
              </p>
              <div className="flex gap-2">
                {onOpenStoryOnlyConfig && (
                  <Button
                    variant="cta"
                    size="md"
                    onClick={onOpenStoryOnlyConfig}
                    disabled={isStoryDisabled}
                    title={storyDisabledReason}
                    className="flex-1"
                    data-tour="whiteboard-create-story"
                  >
                    <BookOpen className="w-4 h-4 mr-2" />
                    {t('whiteboard.story.createStory', 'Story erstellen')}
                  </Button>
                )}
                {isAdmin && onOpenFullConfig && (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={onOpenFullConfig}
                    disabled={isStoryDisabled}
                    title={storyDisabledReason}
                    className="flex-1"
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    {t('whiteboard.story.restartFull', 'Neu starten')}
                  </Button>
                )}
              </div>
              {isAdmin && (
                <div className="hidden lg:block">
                  {onAnalyzeIntelligence && (
                    <StoryIntelligencePanel
                      intelligence={storyIntelligence ?? null}
                      isLoading={isIntelligenceLoading}
                      hasGenerated={hasIntelligenceGenerated}
                      onAnalyze={onAnalyzeIntelligence}
                      disabled={false}
                    />
                  )}
                </div>
              )}
            </div>
          ) : (
            /* No conversation yet — full pipeline; admin also gets dialog-only */
            <div className="space-y-3">
              <p className="text-sm text-text-muted">
                {isAdmin
                  ? t('whiteboard.story.subtitle', 'Erstelle eine vollständige Whiteboard Story')
                  : t('whiteboard.story.subtitleInitial', 'Schreib deine Buchidee in den Chat — oder lass die KI das Brainstorming übernehmen und eine Geschichte schreiben.')}
              </p>
              <div className="flex gap-2">
                {isAdmin && onOpenDialogConfig && (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={onOpenDialogConfig}
                    disabled={isInitialStoryDisabled}
                    title={storyDisabledReason}
                    className="flex-1"
                  >
                    <MessageCircle className="w-4 h-4 mr-2" />
                    {t('whiteboard.story.testDialog', 'Dialog testen')}
                  </Button>
                )}
                {onOpenFullConfig && (
                  <Button
                    variant={isAdmin ? 'primary' : 'cta'}
                    size="md"
                    onClick={onOpenFullConfig}
                    disabled={isInitialStoryDisabled}
                    title={storyDisabledReason}
                    className="flex-1"
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    {isAdmin
                      ? t('whiteboard.story.fullPipeline', 'Vollständige Story')
                      : t('whiteboard.story.startAIConversation', 'Geschichte automatisch erstellen')}
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Persistent pipeline progress — visible before, during, and after generation */}
          <div className="pt-3 border-t border-border/40">
            <PipelineProgressIndicator
              hasConversation={hasConversation}
              whiteboardStory={whiteboardStory}
              bookPipeline={bookPipeline}
              onRetrySectionsOnly={onRetrySectionsOnly}
              onRestartFromScratch={onRestartFromScratch}
              hasGeneratedConcept={hasGeneratedConcept}
            />
          </div>
        </EditorialSection>
      )}

      {/* 3. Blurb Preview Section (admin-only) */}
      <div className="hidden lg:block">
      {onGenerateBlurb && isAdmin && (
        <EditorialSection
          stepNumber={hasCompletedStory ? undefined : (onOpenDialogConfig || onOpenFullConfig || onOpenStoryOnlyConfig) ? 3 : 2}
          isComplete={hasBlurbGenerated && !!blurb}
          showAsNext={hasCompletedStory && !(hasBlurbGenerated && !!blurb)}
          title={t('whiteboard.blurb.title', 'Klappentext')}
          defaultExpanded={true}
        >
          <BlurbPanel
            blurb={blurb ?? null}
            isLoading={isBlurbLoading}
            error={blurbError ?? null}
            hasGenerated={hasBlurbGenerated}
            onGenerate={onGenerateBlurb}
            onRegenerate={onRegenerateBlurb ?? onGenerateBlurb}
            disabled={readinessScore < 0.3}
          />
        </EditorialSection>
      )}
      </div>

      {/* Privacy Controls */}
      <div className="pt-8 mt-auto border-t border-border/40 space-y-3">
        <button
          onClick={onDeleteConversation}
          disabled={isDeleting}
          className={cn(
            'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-transparent',
            'text-text-muted font-bold text-[10px] tracking-widest uppercase',
            'hover:text-red-500 hover:bg-red-500/5 hover:border-red-500/20',
            'transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed'
          )}
        >
          <Trash2 size={14} strokeWidth={2} />
          <span>
            {t('whiteboard.delete.button', 'Gespräch löschen')}
          </span>
        </button>

        <button
          onClick={onStartOver}
          disabled={isDeleting}
          className={cn(
            'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-transparent',
            'text-text-muted font-bold text-[10px] tracking-widest uppercase',
            'hover:text-text-primary hover:bg-highlight hover:border-border',
            'transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed'
          )}
        >
          <RefreshCw size={14} strokeWidth={2} />
          <span>
            {t('whiteboard.quickActions.startOver', 'Neu beginnen')}
          </span>
        </button>
      </div>

      {/* Concept Detail Dialog */}
      {whiteboardStory?.concept && (
        <ConceptDetailDialog
          visible={showConceptDetail}
          concept={whiteboardStory.concept}
          onClose={() => setShowConceptDetail(false)}
          bookId={bookId ?? undefined}
          bookLanguage={bookLanguage}
          onRenamed={onWhiteboardStoryReload}
          onReload={onWhiteboardStoryReload}
        />
      )}
    </div>
  );
}

export default WhiteboardSidepanelContent;
