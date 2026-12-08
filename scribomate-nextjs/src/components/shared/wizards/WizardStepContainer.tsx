'use client';

import React, { useRef, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CommandInput } from '@/components/shared/CommandInput';
import { useAutoScrollToResults } from '@/lib/hooks/useAutoScrollToResults';
import { cn } from '@/lib/utils';
import type { UseCase } from '@/shared/config/usecase.config';

/**
 * Step configuration for header display
 */
export interface StepConfig {
  /** i18n key for step label (e.g., "genre.step.title") */
  labelKey: string;
  /** Fallback label if i18n key not found */
  label?: string;
  /** i18n key for step description */
  descriptionKey: string;
  /** Fallback description if i18n key not found */
  description?: string;
  /** Optional icon component */
  icon?: React.ElementType;
}

/**
 * Props for the WizardStepContainer component
 */
export interface WizardStepContainerProps {
  // ========== STEP METADATA ==========
  /** 1-based step index for display (e.g., "1. Genre") */
  stepIndex: number;
  /** Step configuration for header */
  stepConfig: StepConfig;
  /** Unique key for this step (used for auto-scroll element ID) */
  stepKey: string;

  // ========== COMMAND INPUT ==========
  /** Whether to show the CommandInput (some steps are button-only) */
  showInput?: boolean;
  /** Current prompt value */
  prompt?: string;
  /** Callback when prompt changes */
  onPromptChange?: (value: string) => void;
  /** Callback when generate/submit is triggered */
  onGenerate: () => void;
  /** Use case for model selection */
  useCase: UseCase;
  /** Placeholder text for input */
  placeholder?: string;
  /** Loading state */
  isLoading: boolean;
  /** Disabled state */
  isDisabled?: boolean;
  /** Whether prompt is required for submit (default: true) */
  promptRequired?: boolean;
  /** Minimum textarea height */
  minHeight?: number;

  // ========== WHITEBOARD INTEGRATION ==========
  /** Suggested prompt from whiteboard */
  suggestedPrompt?: string;
  /** Show whiteboard badge when using suggested prompt */
  showWhiteboardBadge?: boolean;

  // ========== UI BEHAVIOR ==========
  /** Collapse header when items exist (default: auto based on hasResults) */
  isCollapsed?: boolean;
  /** Enable auto-scroll to results (default: true) */
  enableAutoScroll?: boolean;

  // ========== RESULTS ==========
  /** Whether we have results to display */
  hasResults: boolean;
  /** i18n key for empty state message */
  emptyMessageKey: string;
  /** Fallback empty state message */
  emptyMessage?: string;
  /** Icon for empty state (default: Sparkles) */
  emptyIcon?: React.ElementType;

  // ========== ADDITIONAL CONTENT ==========
  /** Content to show in header area (e.g., override badges) */
  headerContent?: ReactNode;
  /** Content to show between input and results (e.g., context displays) */
  contextContent?: ReactNode;
  /** Action bar between context and results (e.g., "Add All" button for multi-select steps) */
  actionBar?: ReactNode;
  /** Custom footer for CommandInput */
  inputFooter?: ReactNode;
  /** Custom send button text for header-only mode */
  sendButtonText?: ReactNode;

  // ========== RESULTS RENDERING ==========
  /** Results content (typically mapped EntityCards) */
  children: ReactNode;

  // ========== STYLING ==========
  /** Additional className for container */
  className?: string;
}

/**
 * WizardStepContainer - Generic container for wizard step content
 *
 * Provides consistent layout for all wizard steps:
 * - CommandInput with collapsible header
 * - Auto-scroll to results
 * - Empty state display
 * - Slot for step-specific context content
 *
 * @example Basic usage
 * ```tsx
 * <WizardStepContainer
 *   stepIndex={1}
 *   stepConfig={{ labelKey: 'genre.step.title', descriptionKey: 'genre.step.description' }}
 *   stepKey="genre"
 *   prompt={prompt}
 *   onPromptChange={setPrompt}
 *   onGenerate={handleGenerate}
 *   useCase="create-genre"
 *   isLoading={isLoading}
 *   hasResults={items.length > 0}
 *   emptyMessageKey="bookCreator.noSuggestions"
 * >
 *   {items.map(item => <EntityCard key={item.id} ... />)}
 * </WizardStepContainer>
 * ```
 *
 * @example With context content (Section Creator draft step)
 * ```tsx
 * <WizardStepContainer
 *   stepIndex={2}
 *   stepConfig={STEP_CONFIG.drafts}
 *   stepKey="drafts"
 *   showInput={false}
 *   sendButtonText="Generate Draft"
 *   onGenerate={handleGenerateDraft}
 *   useCase="generate-drafts"
 *   isLoading={isLoading}
 *   hasResults={drafts.length > 0}
 *   emptyMessageKey="sectionCreator.noDrafts"
 *   contextContent={
 *     <div className="px-6 py-4 bg-violet-500/5">
 *       <p>Based on: {currentBeat.title}</p>
 *     </div>
 *   }
 * >
 *   {drafts.map(draft => <EntityCard key={draft.id} ... />)}
 * </WizardStepContainer>
 * ```
 */
export function WizardStepContainer({
  // Step metadata
  stepIndex,
  stepConfig,
  stepKey,

  // Command input
  showInput = true,
  prompt,
  onPromptChange,
  onGenerate,
  useCase,
  placeholder,
  isLoading,
  isDisabled = false,
  promptRequired = true,
  minHeight = 66,

  // Whiteboard
  suggestedPrompt,
  showWhiteboardBadge = false,

  // UI behavior
  isCollapsed,
  enableAutoScroll = true,

  // Results
  hasResults,
  emptyMessageKey,
  emptyMessage,
  emptyIcon: EmptyIcon = Sparkles,

  // Additional content
  headerContent,
  contextContent,
  actionBar,
  inputFooter,
  sendButtonText,

  // Results rendering
  children,

  // Styling
  className,
}: WizardStepContainerProps) {
  const { t } = useTranslation();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const resultsElementId = `wizard-results-${stepKey}`;

  // Auto-scroll to results when they appear
  useAutoScrollToResults({
    scrollContainerRef,
    isLoading,
    hasResults,
    resultsElementId,
    enabled: enableAutoScroll,
  });

  // Auto-collapse when results exist (unless explicitly set)
  const shouldCollapse = isCollapsed ?? hasResults;

  // Build title with step number
  const title = `${stepIndex}. ${t(stepConfig.labelKey, stepConfig.label ?? '')}`;
  const subtitle = t(stepConfig.descriptionKey, stepConfig.description ?? '');

  return (
    <div
      ref={scrollContainerRef}
      className={cn('h-full flex flex-col p-6 overflow-y-auto', className)}
    >
      {/* Header Content (badges, context indicators) */}
      {headerContent && (
        <div className="shrink-0 mb-4">
          {headerContent}
        </div>
      )}

      {/* Command Input Section */}
      <div className="shrink-0 mb-6">
        <CommandInput
          value={showInput ? prompt : undefined}
          onChange={showInput ? onPromptChange : undefined}
          onSubmit={onGenerate}
          useCase={useCase}
          placeholder={placeholder}
          isLoading={isLoading}
          isDisabled={isDisabled}
          promptRequired={promptRequired}
          title={title}
          subtitle={subtitle}
          isCollapsed={shouldCollapse}
          suggestedPrompt={suggestedPrompt}
          stepKey={stepKey}
          showWhiteboardBadge={showWhiteboardBadge}
          sendButtonText={sendButtonText}
          minHeight={minHeight}
          footer={inputFooter}
        />
      </div>

      {/* Context Content (step-specific displays between input and results) */}
      {contextContent && (
        <div className="shrink-0 mb-6">
          {contextContent}
        </div>
      )}

      {/* Action Bar (e.g., "Add All" button for multi-select steps) */}
      {actionBar && (
        <div className="shrink-0 mb-4">
          {actionBar}
        </div>
      )}

      {/* Results Section */}
      <div id={resultsElementId} className="flex-1 space-y-4">
        {!hasResults ? (
          <div className="h-full flex items-center justify-center text-center py-16">
            <div className="text-text-muted">
              <EmptyIcon
                className="w-16 h-16 mx-auto mb-4 opacity-20"
                strokeWidth={1}
              />
              <p className="font-light italic tracking-wide">
                {t(emptyMessageKey, emptyMessage ?? '')}
              </p>
            </div>
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
