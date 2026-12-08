/**
 * SectionImageRow - Individual section row with image status and actions
 *
 * Displays section title, generation status, and image thumbnail.
 * Supports generate, regenerate, and preview actions.
 * Supports expandable moments for multi-image sections.
 *
 * @see Story TTI04: Section Images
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
  Clock,
  RefreshCw,
  Coins,
  ChevronDown,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { ImagePreviewModal } from './ImagePreviewModal';
import { SectionMomentRow } from './SectionMomentRow';
import { GDriveImage } from '@/components/shared/GDriveImage';
import type { SectionImageStatus } from '@/lib/hooks/illustration/useSectionImages';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import type { MomentRowCharacter } from './SectionMomentRow';

// Format credits with thousands separator
const formatCredits = (credits: number) => {
  return credits.toLocaleString('en-US');
};

// Thumbnail size
const THUMBNAIL_SIZE = 'w-12 h-12';

interface SectionImageRowProps {
  section: SectionImageStatus;
  onGenerate: (sectionId: string) => void;
  onRegenerate: (sectionId: string) => void;
  disabled: boolean;
  estimatedCredits: number;
  /** Moments for this section (multi-image feature) */
  moments?: SectionMoment[];
  /** Available characters for moment-character linking */
  characters?: MomentRowCharacter[];
  /** Extract moments callback */
  onExtractMoments?: (sectionId: string) => void;
  /** Generate moment image callback */
  onGenerateMoment?: (sectionId: string, momentId: string, momentDescription: string, aspectRatio?: string) => void;
  /** Aspect ratio change callback */
  onMomentAspectRatioChange?: (sectionId: string, momentId: string, aspectRatio: string) => void;
  /** Check if moment is generating */
  isMomentGenerating?: (sectionId: string, momentId: string) => boolean;
  /** Get moment error */
  getMomentError?: (sectionId: string, momentId: string) => string | undefined;
  /** Delete moment image callback */
  onDeleteMoment?: (sectionId: string, momentId: string) => void;
  /** Is extraction in progress */
  isExtracting?: boolean;
}

export function SectionImageRow({
  section,
  onGenerate,
  onRegenerate,
  disabled,
  estimatedCredits,
  moments = [],
  characters = [],
  onExtractMoments,
  onGenerateMoment,
  onMomentAspectRatioChange,
  onDeleteMoment,
  isMomentGenerating,
  getMomentError,
  isExtracting = false,
}: SectionImageRowProps) {
  const { t } = useTranslation();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(moments.length > 0);

  const {
    sectionId,
    sectionIndex,
    sectionTitle,
    hasImage,
    imageUrl,
    isGenerating,
    error,
  } = section;

  const hasMoments = moments.length > 0;
  const momentsWithImages = moments.filter((m) => !!m.image?.imageUrl).length;

  // Determine status icon and text
  const renderStatus = () => {
    if (isGenerating) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
          <Loader2 className="w-3 h-3 animate-spin" />
          {t('illustration.generating', 'Generating...')}
        </span>
      );
    }

    if (error) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
          <AlertCircle className="w-3 h-3" />
          {t('illustration.error', 'Error')}
        </span>
      );
    }

    if (hasImage) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
          <CheckCircle2 className="w-3 h-3" />
          {t('illustration.ready', 'Ready')}
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 text-xs text-text-muted">
        <Clock className="w-3 h-3" />
        {t('illustration.pending', 'Pending')}
      </span>
    );
  };

  // Render action button/thumbnail
  const renderAction = () => {
    // Loading state while generating
    if (isGenerating && !hasImage) {
      return (
        <div className={`${THUMBNAIL_SIZE} flex items-center justify-center bg-surface rounded-md`}>
          <Loader2 className="w-5 h-5 animate-spin text-accent-violet" />
        </div>
      );
    }

    // Image thumbnail with hover regenerate button (same pattern as ProtagonistSection)
    if (hasImage && imageUrl) {
      return (
        <div className="relative group inline-block">
          {/* Clickable thumbnail - opens modal */}
          <button
            onClick={() => setIsModalOpen(true)}
            className={`${THUMBNAIL_SIZE} rounded-md overflow-hidden border border-border
                       hover:border-primary transition-colors cursor-pointer`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <GDriveImage
              src={imageUrl}
              alt={sectionTitle}
              className="w-full h-full object-cover"
            />
          </button>

          {/* Regenerate button - top right corner on hover, always visible when generating */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRegenerate(sectionId);
            }}
            disabled={isGenerating}
            className={`absolute -top-2 -right-2 w-6 h-6 flex items-center justify-center
                       bg-panel border border-border rounded-full shadow-md
                       transition-opacity hover:bg-highlight-hover disabled:cursor-not-allowed
                       ${isGenerating ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
            aria-label={t('illustration.regenerate', 'Regenerate')}
          >
            {isGenerating ? (
              <Loader2 className="w-3 h-3 text-primary animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3 text-text-secondary" />
            )}
          </button>
        </div>
      );
    }

    // Generate button (when no image yet)
    return (
      <IconButton
        variant="primary"
        size="md"
        styleMode="outline"
        onClick={() => onGenerate(sectionId)}
        disabled={disabled || isGenerating}
        tooltip={
          disabled
            ? t('illustration.protagonistRequired', 'Protagonist image required')
            : t('illustration.generateImage', 'Generate image')
        }
      >
        <ImageIcon className="w-4 h-4" />
      </IconButton>
    );
  };

  // Render expand/collapse button for moments
  const renderExpandButton = () => {
    if (!hasMoments && !onExtractMoments) return null;

    return (
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="p-0.5 rounded hover:bg-highlight-hover transition-colors"
        aria-label={isExpanded ? 'Collapse moments' : 'Expand moments'}
      >
        {isExpanded ? (
          <ChevronDown className="w-4 h-4 text-text-muted" />
        ) : (
          <ChevronRight className="w-4 h-4 text-text-muted" />
        )}
      </button>
    );
  };

  // Render extract moments button
  const renderExtractButton = () => {
    if (!onExtractMoments || hasMoments) return null;

    return (
      <IconButton
        variant="primary"
        size="sm"
        styleMode="tinted"
        onClick={() => onExtractMoments(sectionId)}
        disabled={disabled || isExtracting}
        tooltip={t('illustration.extractMoments', 'Extract moments')}
      >
        {isExtracting ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Sparkles className="w-3.5 h-3.5" />
        )}
      </IconButton>
    );
  };

  return (
    <div className="space-y-1">
      {/* Main section row */}
      <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-surface/50 hover:bg-surface transition-colors">
        {/* Expand/collapse for moments */}
        {renderExpandButton()}

        {/* Section info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-muted font-medium">
              {sectionIndex + 1}.
            </span>
            <p className="text-sm font-medium text-text-primary truncate">
              {sectionTitle}
            </p>
            {/* Moment count badge */}
            {hasMoments && (
              <span className="text-[10px] text-text-muted bg-surface px-1.5 py-0.5 rounded-full">
                {momentsWithImages}/{moments.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 mt-0.5">
            {renderStatus()}

            {/* Cost hint when no image */}
            {!hasImage && !hasMoments && !isGenerating && !disabled && (
              <span className="inline-flex items-center gap-1 text-xs text-text-muted">
                <Coins className="w-3 h-3" />
                ~{formatCredits(estimatedCredits)}
              </span>
            )}

            {/* Error message */}
            {error && (
              <RichTooltip content={error} size="compact">
                <span
                  className="text-xs text-red-500 truncate max-w-[150px]"
                >
                  {error}
                </span>
              </RichTooltip>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {/* Extract moments button (shown when no moments exist) */}
          {renderExtractButton()}

          {/* Single image action (legacy mode when no moments) */}
          {!hasMoments && renderAction()}
        </div>
      </div>

      {/* Expandable moments list */}
      {hasMoments && isExpanded && (
        <div className="space-y-1 pl-2">
          {moments.map((moment, idx) => (
            <SectionMomentRow
              key={moment.id}
              moment={moment}
              momentIndex={idx}
              characters={characters}
              onGenerate={(momentId, description, aspectRatio) =>
                onGenerateMoment?.(sectionId, momentId, description, aspectRatio)
              }
              onRegenerate={(momentId, description, aspectRatio) =>
                onGenerateMoment?.(sectionId, momentId, description, aspectRatio)
              }
              onDelete={onDeleteMoment
                ? (momentId) => onDeleteMoment(sectionId, momentId)
                : undefined
              }
              onAspectRatioChange={(momentId, aspectRatio) =>
                onMomentAspectRatioChange?.(sectionId, momentId, aspectRatio)
              }
              isGenerating={isMomentGenerating?.(sectionId, moment.id) || false}
              error={getMomentError?.(sectionId, moment.id)}
              disabled={disabled}
              estimatedCredits={estimatedCredits}
            />
          ))}
        </div>
      )}

      {/* Image Preview Modal (for legacy single-image mode) */}
      {hasImage && imageUrl && !hasMoments && (
        <ImagePreviewModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          imageUrl={imageUrl}
          title={`${sectionIndex + 1}. ${sectionTitle}`}
          onRegenerate={() => onRegenerate(sectionId)}
          isRegenerating={isGenerating}
        />
      )}
    </div>
  );
}
