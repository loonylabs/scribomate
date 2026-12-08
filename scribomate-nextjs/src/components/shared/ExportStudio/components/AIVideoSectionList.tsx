/**
 * AIVideoSectionList Component
 *
 * Lists sections and their moments for AI video generation.
 * Shows generation status and allows generating videos per moment or all at once.
 *
 * @since TTV Integration v1.0
 */

'use client';

import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  ChevronRight,
  Film,
  Sparkles,
  Loader2,
  CheckCircle,
  AlertCircle,
  Play,
  ImageIcon,
} from 'lucide-react';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { Button } from '@/components/design-system/Button';
import type { MomentVideoState, MomentVideoStatus } from '@/lib/ttv/types';
import type { GeneratePromptInput } from '@/lib/hooks/exports/useMomentVideos';

/**
 * Moment data structure from illustration data
 */
export interface MomentData {
  id: string;
  description: string;
  visualElements?: string[];
  mood?: string;
  characters: Array<{ name: string; visualDescription: string }>;
  image?: {
    storagePath?: string;
    imageUrl?: string;
  };
}

/**
 * Section data structure
 */
export interface SectionData {
  id: string;
  name: string;
  moments: MomentData[];
}

interface AIVideoSectionListProps {
  sections: SectionData[];
  momentVideos: Record<string, MomentVideoState>;
  storyTitle?: string;
  onGeneratePrompt: (momentId: string, input: GeneratePromptInput) => Promise<string | null>;
  onGenerateVideo: (input: {
    sectionId: string;
    momentId: string;
    prompt: string;
    referenceImagePath?: string;
  }) => Promise<void>;
  onGenerateAllForSection: (
    sectionId: string,
    moments: Array<{ momentId: string; input: GeneratePromptInput; referenceImagePath?: string }>
  ) => Promise<void>;
  disabled?: boolean;
}

/**
 * Get status icon based on video state
 */
function StatusIcon({ status }: { status: MomentVideoStatus }) {
  switch (status) {
    case 'completed':
      return <CheckCircle className="h-4 w-4 text-green-500" />;
    case 'error':
      return <AlertCircle className="h-4 w-4 text-red-500" />;
    case 'generating-prompt':
    case 'pending':
    case 'processing':
      return <Loader2 className="h-4 w-4 text-violet-500 animate-spin" />;
    default:
      return <Film className="h-4 w-4 text-text-muted" />;
  }
}

/**
 * Get status text
 */
function getStatusText(status: MomentVideoStatus, t: (key: string, fallback: string) => string): string {
  switch (status) {
    case 'completed':
      return t('export.videoReady', 'Ready');
    case 'error':
      return t('export.videoError', 'Error');
    case 'generating-prompt':
      return t('export.generatingPrompt', 'Generating prompt...');
    case 'pending':
      return t('export.videoPending', 'Queued');
    case 'processing':
      return t('export.videoProcessing', 'Generating...');
    default:
      return t('export.videoIdle', 'Not generated');
  }
}

/**
 * Single moment row component with expandable details
 */
function MomentRow({
  moment,
  sectionId,
  videoState,
  storyTitle,
  onGeneratePrompt,
  onGenerateVideo,
  disabled,
}: {
  moment: MomentData;
  sectionId: string;
  videoState: MomentVideoState | null;
  storyTitle?: string;
  onGeneratePrompt: (momentId: string, input: GeneratePromptInput) => Promise<string | null>;
  onGenerateVideo: (input: {
    sectionId: string;
    momentId: string;
    prompt: string;
    referenceImagePath?: string;
  }) => Promise<void>;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const status = videoState?.status || 'idle';
  const isProcessing =
    status === 'generating-prompt' || status === 'pending' || status === 'processing';
  const hasImage = !!moment.image?.imageUrl;
  const hasGeneratedPrompt = !!videoState?.prompt;

  const handleGenerate = useCallback(async () => {
    if (isGenerating || isProcessing || disabled) return;

    setIsGenerating(true);
    try {
      // Generate prompt if not available
      let prompt: string | undefined = videoState?.prompt;
      if (!prompt) {
        const generatedPrompt = await onGeneratePrompt(moment.id, {
          momentDescription: moment.description,
          visualElements: moment.visualElements,
          mood: moment.mood,
          characters: moment.characters,
          storyTitle,
        });
        if (!generatedPrompt) return;
        prompt = generatedPrompt;
      }

      // Generate video
      await onGenerateVideo({
        sectionId,
        momentId: moment.id,
        prompt,
        referenceImagePath: moment.image?.storagePath,
      });
    } finally {
      setIsGenerating(false);
    }
  }, [
    isGenerating,
    isProcessing,
    disabled,
    videoState?.prompt,
    onGeneratePrompt,
    onGenerateVideo,
    moment,
    sectionId,
    storyTitle,
  ]);

  // Generate button tooltip based on current state
  const getButtonTooltip = () => {
    if (isProcessing) return t('export.videoProcessingTooltip', 'Video is being generated...');
    if (hasGeneratedPrompt) return t('export.regenerateVideoTooltip', 'Regenerate video with existing prompt');
    return t('export.generateVideoTooltip', 'Generate AI prompt from moment text, then create video');
  };

  return (
    <div className="py-2 px-3 hover:bg-highlight-hover rounded">
      {/* Main row - clickable to expand */}
      <div
        className="flex items-center justify-between cursor-pointer"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {/* Expand/collapse indicator */}
          {isExpanded ? (
            <ChevronDown className="h-4 w-4 text-text-muted flex-shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-text-muted flex-shrink-0" />
          )}

          {/* Thumbnail image */}
          <div className="w-10 h-10 rounded overflow-hidden flex-shrink-0 bg-surface border border-border">
            {hasImage ? (
              <GDriveImage
                src={moment.image!.imageUrl}
                alt={moment.description}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <ImageIcon className="h-4 w-4 text-text-muted" />
              </div>
            )}
          </div>

          {/* Status icon and text */}
          <StatusIcon status={status} />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-text-primary truncate">{moment.description}</p>
            <p className="text-xs text-text-muted">{getStatusText(status, t)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-2">
          {/* Preview button if video exists */}
          {status === 'completed' && videoState?.videoUrl && (
            <Button
              variant="secondary"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                window.open(videoState.videoUrl, '_blank');
              }}
              title={t('export.previewVideo', 'Preview video')}
            >
              <Play className="h-3.5 w-3.5" />
            </Button>
          )}

          {/* Generate button */}
          {status !== 'completed' && (
            <Button
              variant="primary"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                handleGenerate();
              }}
              disabled={disabled || isProcessing || isGenerating}
              title={getButtonTooltip()}
            >
              {isProcessing || isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Expanded details */}
      {isExpanded && (
        <div className="mt-3 ml-7 pl-3 border-l-2 border-border space-y-3">
          {/* Original moment text */}
          <div>
            <p className="text-xs font-medium text-text-muted mb-1">
              {t('export.originalMomentText', 'Original Moment Text')}
            </p>
            <p className="text-sm text-text-secondary bg-surface rounded p-2">
              {moment.description}
            </p>
            {moment.visualElements && moment.visualElements.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {moment.visualElements.map((el, i) => (
                  <span key={i} className="text-xs bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 px-1.5 py-0.5 rounded">
                    {el}
                  </span>
                ))}
              </div>
            )}
            {moment.mood && (
              <p className="text-xs text-text-muted mt-1">
                {t('export.mood', 'Mood')}: {moment.mood}
              </p>
            )}
          </div>

          {/* Generated video prompt (if exists) */}
          {hasGeneratedPrompt && (
            <div>
              <p className="text-xs font-medium text-text-muted mb-1">
                {t('export.generatedVideoPrompt', 'Generated Video Prompt')}
              </p>
              <p className="text-sm text-text-secondary bg-mint-50 dark:bg-mint-900/20 rounded p-2 border border-mint-200 dark:border-mint-800">
                {videoState!.prompt}
              </p>
            </div>
          )}

          {/* No prompt yet */}
          {!hasGeneratedPrompt && status === 'idle' && (
            <p className="text-xs text-text-muted italic">
              {t('export.noPromptYet', 'Click the generate button to create an AI video prompt from this moment.')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Section group component
 */
function SectionGroup({
  section,
  momentVideos,
  storyTitle,
  onGeneratePrompt,
  onGenerateVideo,
  onGenerateAllForSection,
  disabled,
}: {
  section: SectionData;
  momentVideos: Record<string, MomentVideoState>;
  storyTitle?: string;
  onGeneratePrompt: (momentId: string, input: GeneratePromptInput) => Promise<string | null>;
  onGenerateVideo: (input: {
    sectionId: string;
    momentId: string;
    prompt: string;
    referenceImagePath?: string;
  }) => Promise<void>;
  onGenerateAllForSection: (
    sectionId: string,
    moments: Array<{ momentId: string; input: GeneratePromptInput; referenceImagePath?: string }>
  ) => Promise<void>;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(true);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);

  const completedCount = section.moments.filter(
    (m) => momentVideos[m.id]?.status === 'completed'
  ).length;
  const totalCount = section.moments.length;
  const hasIncomplete = completedCount < totalCount;

  const handleGenerateAll = useCallback(async () => {
    if (isGeneratingAll || disabled || !hasIncomplete) return;

    setIsGeneratingAll(true);
    try {
      const momentsToGenerate = section.moments
        .filter((m) => momentVideos[m.id]?.status !== 'completed')
        .map((m) => ({
          momentId: m.id,
          input: {
            momentDescription: m.description,
            visualElements: m.visualElements,
            mood: m.mood,
            characters: m.characters,
            storyTitle,
          },
          referenceImagePath: m.image?.storagePath,
        }));

      await onGenerateAllForSection(section.id, momentsToGenerate);
    } finally {
      setIsGeneratingAll(false);
    }
  }, [
    isGeneratingAll,
    disabled,
    hasIncomplete,
    section,
    momentVideos,
    storyTitle,
    onGenerateAllForSection,
  ]);

  if (section.moments.length === 0) return null;

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      {/* Section Header */}
      <div
        className="flex items-center justify-between px-3 py-2 bg-surface cursor-pointer"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-2">
          {isExpanded ? (
            <ChevronDown className="h-4 w-4 text-text-muted" />
          ) : (
            <ChevronRight className="h-4 w-4 text-text-muted" />
          )}
          <span className="font-medium text-text-primary">{section.name}</span>
          <span className="text-xs text-text-muted">
            ({completedCount}/{totalCount})
          </span>
        </div>

        {hasIncomplete && (
          <Button
            variant="primary"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              handleGenerateAll();
            }}
            disabled={disabled || isGeneratingAll}
          >
            {isGeneratingAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 mr-1" />
            )}
            {t('export.generateAll', 'Generate All')}
          </Button>
        )}
      </div>

      {/* Moments List */}
      {isExpanded && (
        <div className="divide-y divide-border">
          {section.moments.map((moment) => (
            <MomentRow
              key={moment.id}
              moment={moment}
              sectionId={section.id}
              videoState={momentVideos[moment.id] || null}
              storyTitle={storyTitle}
              onGeneratePrompt={onGeneratePrompt}
              onGenerateVideo={onGenerateVideo}
              disabled={disabled}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Main AIVideoSectionList component
 */
export function AIVideoSectionList({
  sections,
  momentVideos,
  storyTitle,
  onGeneratePrompt,
  onGenerateVideo,
  onGenerateAllForSection,
  disabled = false,
}: AIVideoSectionListProps) {
  const { t } = useTranslation();

  if (sections.length === 0) {
    return (
      <div className="text-center py-8">
        <Film className="h-8 w-8 text-text-muted mx-auto mb-2" />
        <p className="text-sm text-text-muted">
          {t('export.noMomentsForVideo', 'No moments available for video generation.')}
        </p>
        <p className="text-xs text-text-muted mt-1">
          {t('export.extractMomentsFirst', 'Extract moments from sections first in the Image tab.')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {sections.map((section) => (
        <SectionGroup
          key={section.id}
          section={section}
          momentVideos={momentVideos}
          storyTitle={storyTitle}
          onGeneratePrompt={onGeneratePrompt}
          onGenerateVideo={onGenerateVideo}
          onGenerateAllForSection={onGenerateAllForSection}
          disabled={disabled}
        />
      ))}
    </div>
  );
}
