/**
 * ThumbnailStage - Visual centerpiece of the thumbnail modal.
 *
 * Renders one of four states:
 *  - Generate mode, no thumbnail → empty-state CTA
 *  - Generate mode, active thumbnail → big preview + details disclosure
 *  - Compose mode, no base image → large drop-hero (the primary input)
 *  - Compose mode, with base image → base preview with "change image" overlay button
 *
 * The stage container is fixed 16:9 aspect by default with object-contain,
 * so a 9:16 thumbnail still shows correct proportions without distorting layout.
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, Expand, ChevronDown, ChevronUp, Sparkles, ImageIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { THUMBNAIL_PRESETS } from '@/lib/config/thumbnail';
import type { ThumbnailData } from '@/types/series.types';

export type ThumbnailMode = 'generate' | 'compose';

interface BaseImageInfo {
  imageUrl: string;
  name: string;
}

interface ThumbnailStageProps {
  mode: ThumbnailMode;
  /** The currently active thumbnail (gallery selection) */
  activeThumbnail: ThumbnailData | null;
  /** In compose mode, the currently selected base image (or null) */
  composeBaseImage?: BaseImageInfo | null;
  /**
   * In compose mode + base image selected, render the live composed preview
   * (image + overlay + text) in the stage. If omitted, the bare base image is
   * shown instead.
   */
  composePreviewSlot?: React.ReactNode;
  /** Called when user clicks empty-state CTA in generate mode (no thumbnail yet) */
  onGenerateClick?: () => void;
  /** Called when user wants to pick / change the compose base image */
  onPickBaseImage?: () => void;
  /** Called when user clicks the lightbox/expand button */
  onLightbox?: (imageUrl: string) => void;
  /** Disable interactive controls (during generation) */
  disabled?: boolean;
}

export function ThumbnailStage({
  mode,
  activeThumbnail,
  composeBaseImage,
  composePreviewSlot,
  onGenerateClick,
  onPickBaseImage,
  onLightbox,
  disabled,
}: ThumbnailStageProps) {
  const { t } = useTranslation();
  const [showDetails, setShowDetails] = useState(false);

  const presetLabel = activeThumbnail?.presetId
    ? THUMBNAIL_PRESETS.find((p) => p.id === activeThumbnail.presetId)?.label
    : undefined;

  return (
    <div className="w-full h-full flex flex-col min-h-0 overflow-hidden">
      {/*
        Preview area — takes all available height, image hugs the BOTTOM of
        the area so it sits just above the sheet's drag handle on mobile.
        The aspect-video container shrinks proportionally to fit both the
        available width and height so the preview never clips.
      */}
      <div
        className={cn(
          'flex-1 min-h-0 flex justify-center px-2 pt-2 pb-1 sm:px-6 sm:pt-6 sm:pb-3',
          // When an image is shown the preview is centered in the stage on
          // every breakpoint. The bottom-anchored layout was only needed for
          // the empty/hero states where it had no negative effect; with an
          // image present `items-end` made the preview look detached from the
          // stage on desktop. items-center is the universal choice here.
          'items-center',
        )}
      >
        <div
          className={cn(
            'rounded-xl overflow-hidden relative group flex items-center justify-center',
            // Frame chrome (bg + border) is only meaningful when the stage
            // is empty or showing a drop-zone affordance. When the actual
            // generated/composed image is rendered, the image is its own
            // visual frame — extra bg/border around it produces the
            // "double border + padding" effect users called out.
            (mode === 'compose' && !composeBaseImage) || (mode === 'generate' && !activeThumbnail)
              ? 'bg-surface/40'
              : '',
            mode === 'compose' && !composeBaseImage
              ? 'border-2 border-dashed border-violet-500/40 hover:border-violet-500/70 transition-colors'
              : (mode === 'generate' && !activeThumbnail)
                ? 'border border-border/50'
                : '',
          )}
          style={{
            aspectRatio: '16 / 9',
            maxWidth: 'min(100%, 768px)',
            maxHeight: '100%',
          }}
        >
        {mode === 'compose' && !composeBaseImage ? (
          <ComposeBaseImageHero onPickBaseImage={onPickBaseImage} disabled={disabled} />
        ) : mode === 'compose' && composeBaseImage ? (
          <>
            {composePreviewSlot ? (
              <div className="w-full h-full flex items-center justify-center">
                {composePreviewSlot}
              </div>
            ) : (
              // Fallback: bare base image
              <GDriveImage
                src={composeBaseImage.imageUrl}
                alt={composeBaseImage.name}
                className="w-full h-full object-contain"
              />
            )}
            {/* Top-right overlay actions: enlarge (saved compose) + change image */}
            <div className="absolute top-3 right-3 flex items-center gap-2">
              {onLightbox && activeThumbnail && (
                <button
                  onClick={() => onLightbox(activeThumbnail.imageUrl)}
                  className="p-2 rounded-lg bg-black/60 backdrop-blur-sm text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/80"
                  title={t('common.enlarge', 'Enlarge')}
                  aria-label={t('common.enlarge', 'Enlarge')}
                >
                  <Expand className="h-4 w-4" />
                </button>
              )}
              {onPickBaseImage && !disabled && (
                <button
                  onClick={onPickBaseImage}
                  className="px-3 py-1.5 rounded-lg bg-black/60 backdrop-blur-sm text-white text-xs font-medium hover:bg-black/80 transition-colors flex items-center gap-1.5"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  {t('export.compose.changeImage', 'Change image')}
                </button>
              )}
            </div>
          </>
        ) : activeThumbnail ? (
          <>
            <GDriveImage
              src={activeThumbnail.imageUrl}
              alt="Thumbnail preview"
              className="w-full h-full object-contain"
            />
            {/* Lightbox button */}
            {onLightbox && (
              <button
                onClick={() => onLightbox(activeThumbnail.imageUrl)}
                className="absolute top-3 right-3 p-2 rounded-lg bg-black/60 backdrop-blur-sm text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/80"
                title={t('common.enlarge', 'Enlarge')}
              >
                <Expand className="h-4 w-4" />
              </button>
            )}
          </>
        ) : (
          // Generate mode, no thumbnail yet
          <EmptyStateCTA onGenerateClick={onGenerateClick} disabled={disabled} />
        )}
        </div>
      </div>

      {/* Details disclosure — desktop only; on mobile every pixel goes to preview */}
      {activeThumbnail && mode === 'generate' && (
        <div className="hidden sm:block shrink-0 w-full max-w-3xl mx-auto px-3 sm:px-6 pb-2">
          <button
            onClick={() => setShowDetails((v) => !v)}
            className="flex items-center gap-1.5 text-xs text-text-muted hover:text-text-secondary transition-colors"
          >
            {showDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {showDetails ? t('common.hideDetails', 'Hide details') : t('common.showDetails', 'Show details')}
          </button>

          {showDetails && (
            <div className="mt-2 rounded-lg border border-border bg-surface/50 p-3 space-y-1.5">
              <p className="text-xs text-text-secondary">
                <span className="font-medium">{t('export.thumbnailConcept', 'Concept')}:</span>{' '}
                {activeThumbnail.thumbnailConcept}
              </p>
              <p className="text-xs text-text-muted">
                <span className="font-medium">{t('export.thumbnailPrompt', 'Prompt')}:</span>{' '}
                {activeThumbnail.prompt}
              </p>
              <div className="flex flex-wrap gap-2 text-[10px] text-text-muted">
                <span>{activeThumbnail.aspectRatio}</span>
                {presetLabel && (
                  <>
                    <span>&middot;</span>
                    <span>{presetLabel}</span>
                  </>
                )}
                <span>&middot;</span>
                <span>LLM: {activeThumbnail.llmModel}</span>
                <span>&middot;</span>
                <span>TTI: {activeThumbnail.ttiModel}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function EmptyStateCTA({ onGenerateClick, disabled }: { onGenerateClick?: () => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <button
      onClick={onGenerateClick}
      disabled={disabled || !onGenerateClick}
      className="flex flex-col items-center justify-center text-center p-8 hover:bg-highlight-hover/30 transition-colors w-full h-full disabled:cursor-not-allowed"
    >
      <Sparkles className="w-12 h-12 text-text-muted mb-4" />
      <p className="text-base text-text-secondary font-medium">
        {t('export.noThumbnail', 'No thumbnail generated yet')}
      </p>
      <p className="text-sm text-text-muted mt-1.5 max-w-md">
        {t('export.thumbnailCTA', 'Click Generate to create a thumbnail for your book')}
      </p>
    </button>
  );
}

function ComposeBaseImageHero({
  onPickBaseImage,
  disabled,
}: {
  onPickBaseImage?: () => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <button
      onClick={onPickBaseImage}
      disabled={disabled || !onPickBaseImage}
      className={cn(
        'flex flex-col items-center justify-center text-center w-full h-full',
        'hover:bg-violet-500/5 transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-60',
      )}
    >
      <ImagePlus className="w-16 h-16 text-violet-400 mb-4" />
      <p className="text-lg text-text-primary font-semibold">
        {t('export.compose.pickBaseImage', 'Choose a base image')}
      </p>
      <p className="text-sm text-text-muted mt-2 max-w-md px-4">
        {t(
          'export.compose.pickBaseImageHint',
          'Pick a character portrait or scene image to start composing your thumbnail.',
        )}
      </p>
    </button>
  );
}
