/**
 * TextOverlaySection - Title + subtitle inputs, AI-suggest buttons,
 * suggestion chips, and styling controls (position/colors/size/background)
 * for the Thumbnail modal.
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Sparkles, Type, BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { Button } from '@/components/design-system/Button';
import { ThumbnailTextControls } from '../../ThumbnailTextControls';
import { SectionFrame } from '../SectionFrame';
import type { ThumbnailMode } from '../ModeTabs';
import type { ThumbnailTextConfig } from '@/types/series.types';

interface TextOverlaySectionProps {
  mode: ThumbnailMode;
  isBusy: boolean;
  isGenerating: boolean;

  titleText: string;
  onChangeTitleText: (s: string) => void;
  isSuggestingTitle: boolean;
  onSuggestTitle: () => void;
  titleSuggestions: string[];
  onClearTitleSuggestions: () => void;

  subtitleText: string;
  onChangeSubtitleText: (s: string) => void;
  isSuggestingSubtitle: boolean;
  onSuggestSubtitle: () => void;
  subtitleSuggestions: string[];
  onClearSubtitleSuggestions: () => void;

  textConfig: ThumbnailTextConfig;
  onChangeTextConfig: (c: ThumbnailTextConfig) => void;

  /**
   * Curiosity-Gap (TI03): Story-analyse trigger + extracted-context panel.
   * `hasContext` gates the title-suggest button; `contextPanel` is rendered
   * above the inputs when present.
   */
  isExtractingContext: boolean;
  hasContext: boolean;
  onExtractContext: () => void;
  contextPanel?: React.ReactNode;

  /**
   * Compose-mode signal: a base image is selected and its description will
   * be forwarded to the title-suggest LLM as `selectedSceneDescription`.
   * Drives a tooltip hint so the user understands why suggestions feel
   * coordinated with the chosen image. Generate-mode always passes false.
   */
  usesImageContext?: boolean;
}

export function TextOverlaySection(props: TextOverlaySectionProps) {
  const { t } = useTranslation();
  const {
    mode, isBusy, isGenerating,
    titleText, onChangeTitleText, isSuggestingTitle, onSuggestTitle, titleSuggestions, onClearTitleSuggestions,
    subtitleText, onChangeSubtitleText, isSuggestingSubtitle, onSuggestSubtitle, subtitleSuggestions, onClearSubtitleSuggestions,
    textConfig, onChangeTextConfig,
    isExtractingContext, hasContext, onExtractContext, contextPanel,
    usesImageContext = false,
  } = props;

  // Progressive unlock — title-suggest needs story context; subtitle-suggest
  // additionally needs a non-empty title so the LLM can complement, not echo.
  const titleSuggestDisabled = isGenerating || isSuggestingTitle || !hasContext;
  const titleSuggestTooltip = !hasContext
    ? t('export.thumbnailAnalyzeFirst', 'Analyze the story first')
    : usesImageContext
      ? t('export.suggestTitleWithImage', 'AI Suggest — uses chosen image')
      : t('export.suggestTitle', 'AI Suggest');
  const subtitleSuggestDisabled = isGenerating || isSuggestingSubtitle || !titleText.trim();
  const subtitleSuggestTooltip = !titleText.trim()
    ? t('export.thumbnailSetTitleFirst', 'Choose a title first')
    : t('export.suggestSubtitle', 'AI Suggest');

  return (
    <SectionFrame
      title={t('export.textOverlay', 'Text Overlay (optional)')}
      icon={<Type className="h-3.5 w-3.5 text-text-muted" />}
    >
      <div className="space-y-2 min-w-0">
        {/* Curiosity Gap — Story analysis trigger + extracted-context panel */}
        {hasContext && contextPanel ? (
          contextPanel
        ) : (
          <Button
            variant="secondary"
            size="sm"
            onClick={onExtractContext}
            disabled={isBusy || isExtractingContext}
            className="w-full justify-center"
          >
            {isExtractingContext
              ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />
              : <BookOpen className="h-3.5 w-3.5 mr-2" />}
            {t('export.thumbnailAnalyzeStory', 'Analyze story')}
          </Button>
        )}

        {/* Title input + AI suggest */}
        <div className="flex items-start gap-2 min-w-0">
          <textarea
            value={titleText}
            onChange={(e) => { onChangeTitleText(e.target.value); onClearTitleSuggestions(); }}
            placeholder={t('export.titlePlaceholder', 'Title text...')}
            className="flex-1 min-w-0 px-3 py-1.5 text-sm rounded-lg border border-border bg-panel text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-violet-500 resize-none"
            maxLength={200}
            rows={2}
            disabled={isBusy}
          />
          <RichTooltip content={titleSuggestTooltip} size="compact">
            <button
              onClick={onSuggestTitle}
              disabled={titleSuggestDisabled}
              className="shrink-0 p-1.5 rounded-lg border border-border hover:bg-highlight-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isSuggestingTitle
                ? <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-500" />
                : <Sparkles className="h-3.5 w-3.5 text-violet-500" />}
            </button>
          </RichTooltip>
        </div>

        {titleSuggestions.length > 0 && (
          <SuggestionChips
            suggestions={titleSuggestions}
            currentValue={titleText}
            onPick={onChangeTitleText}
          />
        )}

        {/* Subtitle input + AI suggest */}
        <div className="flex items-start gap-2 min-w-0">
          <textarea
            value={subtitleText}
            onChange={(e) => { onChangeSubtitleText(e.target.value); onClearSubtitleSuggestions(); }}
            placeholder={t('export.subtitlePlaceholder', 'Subtitle text...')}
            className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-border bg-panel text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-violet-500 resize-none"
            maxLength={200}
            rows={2}
            disabled={isBusy}
          />
          <RichTooltip content={subtitleSuggestTooltip} size="compact">
            <button
              onClick={onSuggestSubtitle}
              disabled={subtitleSuggestDisabled}
              className="shrink-0 p-1.5 rounded-lg border border-border hover:bg-highlight-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isSuggestingSubtitle
                ? <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-500" />
                : <Sparkles className="h-3.5 w-3.5 text-violet-500" />}
            </button>
          </RichTooltip>
        </div>

        {subtitleSuggestions.length > 0 && (
          <SuggestionChips
            suggestions={subtitleSuggestions}
            currentValue={subtitleText}
            onPick={onChangeSubtitleText}
          />
        )}

        {/* Styling controls — only when title or subtitle has content */}
        {(titleText.trim() || subtitleText.trim()) && (
          <div className="mt-2 pt-2 border-t border-border/50">
            <ThumbnailTextControls
              config={textConfig}
              onChange={onChangeTextConfig}
              titlePreview={titleText.trim() || undefined}
              subtitlePreview={subtitleText.trim() || undefined}
              disabled={isBusy}
              hidePositionGrid={mode === 'compose'}
              hideBackground={mode === 'compose'}
              showEffects={mode === 'compose'}
            />
          </div>
        )}
      </div>
    </SectionFrame>
  );
}

function SuggestionChips({
  suggestions,
  currentValue,
  onPick,
}: {
  suggestions: string[];
  currentValue: string;
  onPick: (s: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5 ml-1">
      {suggestions.map((s, i) => (
        <button
          key={i}
          onClick={() => onPick(s)}
          className={cn(
            'px-2 py-0.5 text-xs rounded-full border transition-colors',
            currentValue === s
              ? 'bg-violet-500/20 border-violet-500/40 text-violet-400'
              : 'border-border text-text-secondary hover:bg-highlight-hover',
          )}
        >
          {s}
        </button>
      ))}
    </div>
  );
}
