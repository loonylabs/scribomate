/**
 * SectionMomentRow - Individual moment row with image status and actions
 *
 * Displays moment title, description, generation status, and image thumbnail.
 * Supports generate, regenerate, and preview actions.
 *
 * @see Multi-Image Feature v1.0
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  ImageIcon,
  AlertCircle,
  CheckCircle2,
  CheckCircle,
  Clock,
  RefreshCw,
  Coins,
  Trash2,
  Upload,
  MapPin,
} from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { ImagePreviewModal } from './ImagePreviewModal';
import { AspectRatioToggle } from './AspectRatioToggle';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { getCharacterColorById, getLocationColorById } from '@/lib/config/illustration';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import type { SceneLocation } from '@/shared/types/tti.scene.types';
import type { IllustrationCharacter, CharacterImage } from '@/shared/types/tti.character.types';

/**
 * Minimal flattened character snapshot consumed by the moment row.
 * After R40 `IllustrationCharacter` is slim; the moment row needs the
 * hook-flattened `name`/`image` fields to render badges and detect missing
 * images. The ExportStudio passes `characterIllustrations.characters` here,
 * which carries these computed BC fields.
 */
export interface MomentRowCharacter extends IllustrationCharacter {
  name: string;
  image?: CharacterImage;
}

// Format credits with thousands separator
const formatCredits = (credits: number) => {
  return credits.toLocaleString('en-US');
};

// Get thumbnail dimensions based on aspect ratio
const getThumbnailSize = (aspectRatio: string = '1:1') => {
  switch (aspectRatio) {
    case '16:9':
      return 'w-14 h-8'; // ~1.75:1
    case '9:16':
      return 'w-6 h-10'; // ~0.6:1
    case '4:3':
      return 'w-12 h-9'; // ~1.33:1
    case '3:4':
      return 'w-8 h-10'; // ~0.75:1
    case '1:1':
    default:
      return 'w-10 h-10'; // 1:1
  }
};

interface SectionMomentRowProps {
  moment: SectionMoment;
  momentIndex: number;
  /** Resolved scene location for this moment (from central locations store) */
  sceneLocation?: SceneLocation;
  /** All available scene locations for consistent color assignment */
  allLocations?: SceneLocation[];
  /** Available characters for badge display and enable-logic */
  characters: MomentRowCharacter[];
  onGenerate: (momentId: string, momentDescription: string, aspectRatio?: string) => void;
  onRegenerate: (momentId: string, momentDescription: string, aspectRatio?: string) => void;
  /** Delete moment image callback */
  onDelete?: (momentId: string) => void;
  /** Upload image callback */
  onUpload?: (momentId: string) => void;
  /** Whether an upload is in progress for this moment */
  isUploading?: boolean;
  isGenerating: boolean;
  error?: string;
  /** Base disabled state (e.g., no protagonist image) */
  disabled: boolean;
  estimatedCredits: number;
  /** Callback when aspect ratio changes (for state persistence) */
  onAspectRatioChange?: (momentId: string, aspectRatio: string) => void;
}

export function SectionMomentRow({
  moment,
  momentIndex,
  sceneLocation,
  allLocations,
  characters,
  onGenerate,
  onRegenerate,
  onDelete,
  onUpload,
  isUploading,
  isGenerating,
  error,
  disabled,
  estimatedCredits,
  onAspectRatioChange,
}: SectionMomentRowProps) {
  const { t } = useTranslation();
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Aspect ratio state - initialized from moment or image metadata
  const [aspectRatio, setAspectRatio] = useState<string>(
    moment.image?.aspectRatio || moment.aspectRatio || '1:1'
  );

  const hasImage = !!moment.image?.imageUrl;
  const imageUrl = moment.image?.imageUrl;
  const thumbnailSize = getThumbnailSize(aspectRatio);

  // Get characters present in this moment
  const momentCharacterIds = moment.characterIds ?? [];

  // Check if all characters in this moment have images
  const missingCharacterImages = momentCharacterIds
    .map((id) => {
      const char = characters.find((c) => c.id === id);
      return char && !char.image?.imageUrl ? char.name : null;
    })
    .filter((name): name is string => name !== null);

  // Enable logic: disabled if any character in moment is missing an image
  // Exception: moments without characters (landscapes) are always enabled
  const canGenerateMomentImage = momentCharacterIds.length === 0 || missingCharacterImages.length === 0;
  const effectiveDisabled = disabled || !canGenerateMomentImage;

  // Handle aspect ratio change
  const handleAspectRatioChange = (newRatio: string) => {
    setAspectRatio(newRatio);
    onAspectRatioChange?.(moment.id, newRatio);
  };

  // Determine status icon
  const renderStatus = () => {
    if (isGenerating) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
          <Loader2 className="w-3 h-3 animate-spin" />
        </span>
      );
    }

    if (error) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
          <AlertCircle className="w-3 h-3" />
        </span>
      );
    }

    if (hasImage) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
          <CheckCircle2 className="w-3 h-3" />
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 text-xs text-text-muted">
        <Clock className="w-3 h-3" />
      </span>
    );
  };

  // Render action button/thumbnail
  const renderAction = () => {
    // Loading state while generating
    if (isGenerating && !hasImage) {
      return (
        <div
          className={`${thumbnailSize} flex items-center justify-center bg-surface rounded-md border border-border`}
        >
          <Loader2 className="w-4 h-4 animate-spin text-accent-violet" />
        </div>
      );
    }

    // Image thumbnail with hover regenerate button + aspect ratio toggle
    if (hasImage && imageUrl) {
      return (
        <div className="relative group inline-block">
          {/* Clickable thumbnail - opens modal */}
          <button
            onClick={() => setIsModalOpen(true)}
            className={`${thumbnailSize} rounded-md overflow-hidden border border-border
                       hover:border-primary transition-colors cursor-pointer`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <GDriveImage
              src={imageUrl}
              alt={moment.title}
              className="w-full h-full object-cover"
            />
          </button>

          {/* Aspect Ratio Toggle - top left corner on hover */}
          <AspectRatioToggle
            current={aspectRatio as '1:1' | '16:9' | '9:16'}
            onChange={handleAspectRatioChange}
            disabled={isGenerating}
          />

          {/* Action buttons - top right corner on hover */}
          <div
            className={`absolute -top-1.5 -right-1.5 flex items-center gap-0.5
                       transition-opacity
                       ${isGenerating ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
          >
            {/* Regenerate button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onRegenerate(moment.id, moment.description, aspectRatio);
              }}
              disabled={isGenerating}
              className="w-5 h-5 flex items-center justify-center
                         bg-panel border border-border rounded-full shadow-md
                         hover:bg-highlight-hover disabled:cursor-not-allowed"
              aria-label={t('illustration.regenerate', 'Regenerate')}
            >
              {isGenerating ? (
                <Loader2 className="w-2.5 h-2.5 text-primary animate-spin" />
              ) : (
                <RefreshCw className="w-2.5 h-2.5 text-text-secondary" />
              )}
            </button>

            {/* Upload button */}
            {onUpload && !isGenerating && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onUpload(moment.id);
                }}
                disabled={isUploading}
                className="w-5 h-5 flex items-center justify-center
                           bg-panel border border-border rounded-full shadow-md
                           hover:bg-highlight-hover disabled:cursor-not-allowed"
                aria-label={t('illustration.uploadImage', 'Upload image')}
              >
                {isUploading ? (
                  <Loader2 className="w-2.5 h-2.5 text-primary animate-spin" />
                ) : (
                  <Upload className="w-2.5 h-2.5 text-text-secondary" />
                )}
              </button>
            )}

            {/* Delete button */}
            {onDelete && !isGenerating && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(moment.id);
                }}
                className="w-5 h-5 flex items-center justify-center
                           bg-panel border border-border rounded-full shadow-md
                           hover:bg-danger/10 hover:border-danger/40"
                aria-label={t('illustration.deleteImage', 'Delete image')}
              >
                <Trash2 className="w-2.5 h-2.5 text-danger" />
              </button>
            )}
          </div>
        </div>
      );
    }

    // Placeholder with aspect ratio toggle + generate button (when no image yet)
    const disabledTitle = !canGenerateMomentImage && missingCharacterImages.length > 0
      ? t('illustration.characterImagesRequired', 'Generate images for: {{characters}}', {
          characters: missingCharacterImages.join(', '),
        })
      : disabled
        ? t('illustration.protagonistRequired', 'Protagonist image required')
        : undefined;

    return (
      <div className="relative group inline-block">
        {/* Placeholder box showing aspect ratio */}
        <div
          className={`${thumbnailSize} rounded-md bg-surface border-2 border-dashed border-border
                     flex items-center justify-center`}
        >
          <IconButton
            variant="primary"
            size="sm"
            styleMode="outline"
            onClick={() => onGenerate(moment.id, moment.description, aspectRatio)}
            disabled={effectiveDisabled || isGenerating}
            tooltip={
              disabledTitle ?? t('illustration.generateMomentImage', 'Generate moment image')
            }
          >
            <ImageIcon className="w-3.5 h-3.5" />
          </IconButton>
        </div>

        {/* Aspect Ratio Toggle - top left corner, always visible when no image */}
        <AspectRatioToggle
          current={aspectRatio as '1:1' | '16:9' | '9:16'}
          onChange={handleAspectRatioChange}
          disabled={effectiveDisabled}
          alwaysVisible
        />

        {/* Upload button - top right corner on hover */}
        {onUpload && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onUpload(moment.id);
            }}
            disabled={isUploading}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 flex items-center justify-center
                       bg-panel border border-border rounded-full shadow-md
                       hover:bg-highlight-hover disabled:cursor-not-allowed
                       opacity-0 group-hover:opacity-100 transition-opacity"
            aria-label={t('illustration.uploadImage', 'Upload image')}
          >
            {isUploading ? (
              <Loader2 className="w-2.5 h-2.5 text-primary animate-spin" />
            ) : (
              <Upload className="w-2.5 h-2.5 text-text-secondary" />
            )}
          </button>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="flex items-center gap-2.5 px-2 py-2 rounded-md bg-surface/30 hover:bg-surface/50 transition-colors ml-4">
        {/* Moment info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            {renderStatus()}
            <span className="text-xs text-text-muted">{momentIndex + 1}.</span>
            <p className="text-xs font-medium text-text-primary truncate">
              {moment.title}
            </p>
          </div>

          {/* Character + Location badges */}
          {(momentCharacterIds.length > 0 || sceneLocation) && (
            <div className="flex flex-wrap gap-1 mt-0.5">
              {momentCharacterIds.map((id) => {
                const char = characters.find((c) => c.id === id);
                if (!char) return null;
                const hasCharImage = !!char.image?.imageUrl;
                const colorConfig = getCharacterColorById(id, characters);

                return hasCharImage ? (
                  <RichTooltip
                    key={id}
                    content={
                      <>
                        <div className="font-medium text-text-primary">{char.name}</div>
                        <div className="flex items-center gap-1 text-green-600 dark:text-green-400">
                          <CheckCircle className="w-2.5 h-2.5 flex-shrink-0" />
                          <span>{t('illustration.imageReady', 'Image ready')}</span>
                        </div>
                      </>
                    }
                  >
                    <span
                      className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded
                                 bg-green-500/15 text-green-600 dark:text-green-400"
                    >
                      <CheckCircle className="w-2.5 h-2.5" />
                      {char.name}
                    </span>
                  </RichTooltip>
                ) : (
                  <RichTooltip
                    key={id}
                    content={
                      <>
                        <div className="font-medium text-text-primary">{char.name}</div>
                        <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <AlertCircle className="w-2.5 h-2.5 flex-shrink-0" />
                          <span>{t('illustration.characterImageMissing', '{{name}} - image missing', { name: char.name })}</span>
                        </div>
                      </>
                    }
                  >
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded
                                 ${colorConfig.bg} ${colorConfig.text}`}
                    >
                      {char.name}
                    </span>
                  </RichTooltip>
                );
              })}
              {sceneLocation && (() => {
                const locColor = getLocationColorById(sceneLocation.id, allLocations);
                return (
                  <RichTooltip
                    content={
                      <>
                        <div className={`flex items-center gap-1 ${locColor.text}`}>
                          <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
                          <span className="font-medium">{sceneLocation.name}</span>
                        </div>
                        {sceneLocation.description && (
                          <p className="text-text-muted line-clamp-3">{sceneLocation.description}</p>
                        )}
                      </>
                    }
                  >
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded
                                 ${locColor.bg} ${locColor.text}`}
                    >
                      <MapPin className="w-2.5 h-2.5" />
                      {sceneLocation.name}
                    </span>
                  </RichTooltip>
                );
              })()}
            </div>
          )}

          <div className="flex items-center gap-2 mt-0.5">
            {/* Mood badge */}
            {moment.mood && (
              <span className="text-[10px] text-text-muted truncate max-w-[100px]">
                {moment.mood}
              </span>
            )}

            {/* Cost hint when no image */}
            {!hasImage && !isGenerating && !effectiveDisabled && (
              <span className="inline-flex items-center gap-0.5 text-[10px] text-text-muted">
                <Coins className="w-2.5 h-2.5" />~{formatCredits(estimatedCredits)}
              </span>
            )}

            {/* Error message */}
            {error && (
              <RichTooltip content={error} size="compact">
                <span
                  className="text-[10px] text-red-500 truncate max-w-[100px]"
                >
                  {error}
                </span>
              </RichTooltip>
            )}
          </div>
        </div>

        {/* Action */}
        {renderAction()}
      </div>

      {/* Image Preview Modal */}
      {hasImage && imageUrl && (
        <ImagePreviewModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          imageUrl={imageUrl}
          title={moment.title}
          onRegenerate={() => onRegenerate(moment.id, moment.description)}
          isRegenerating={isGenerating}
        />
      )}
    </>
  );
}
