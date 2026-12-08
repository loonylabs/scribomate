/**
 * ImagePickerModal Component
 *
 * Modal for selecting available moment images to add to the timeline.
 * Shows all moments with images organized by section.
 * Supports variants: each moment shows base image + variant thumbnails.
 *
 * @since Multi-Section Timeline Support (Story 2)
 * @updated Image Variant Feature - variant support
 */

'use client';

import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, ImageIcon, Check, Copy, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { groupImagesByBase, type ImageGroup } from '@/lib/utils/imageGrouping';
import type { HistoryImage } from '@/lib/hooks/illustration/useImageHistory';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';

/**
 * A history image entry for a moment (from batch history)
 */
export interface MomentHistoryImage {
  id: string;
  imageUrl: string;
  storagePath: string;
  variantOf?: string;
  variantPrompt?: string;
  createdAt?: string;
  isCurrent: boolean;
}

/**
 * Moment image item with display info
 */
export interface AvailableMoment {
  momentId: string;
  sectionId: string;
  sectionName: string;
  momentTitle: string;
  imageUrl: string;
  /** Storage path of the currently active image */
  activeStoragePath?: string;
  /** All history images for grouping (base + variants) */
  historyImages?: MomentHistoryImage[];
}

interface ImagePickerModalProps {
  /** Whether the modal is visible */
  visible: boolean;
  /** Close the modal */
  onClose: () => void;
  /** Available moments to display */
  availableMoments: AvailableMoment[];
  /** Callback when a moment is selected (receives imageUrl of the selected image) */
  onSelect: (moment: AvailableMoment) => void;
  /** IDs of moments already on the timeline (to show indicator) */
  existingMomentIds?: string[];
  /** Callback to open the CreateVariantModal for a moment */
  onOpenVariantCreator?: (moment: AvailableMoment) => void;
  /** Check if a moment is currently generating a variant */
  isMomentGenerating?: (sectionId: string, momentId: string) => boolean;
  /** Override modal title (e.g. for replace mode) */
  title?: string;
  /** In replace mode: the imageUrl the target clip currently shows (marks it as active instead of moment's active image) */
  replaceTargetImageUrl?: string;
}

/**
 * Render a single picker thumbnail (w-20 aspect-video)
 */
function PickerThumb({
  imageUrl,
  alt,
  isActive,
  isVariant,
  onClick,
  onCreateVariant,
  title,
}: {
  imageUrl: string;
  alt: string;
  isActive: boolean;
  isVariant: boolean;
  onClick: () => void;
  onCreateVariant?: () => void;
  title?: string;
}) {
  const { t } = useTranslation();

  const buttonEl = (
    <button
      type="button"
      onClick={() => { if (!isActive) onClick(); }}
      disabled={isActive}
      className={cn(
        'relative w-full aspect-video rounded overflow-hidden border-2 transition-all',
        isActive
          ? 'border-primary ring-1 ring-primary/30 opacity-60 cursor-default'
          : isVariant
            ? 'border-amber-500/40 hover:border-amber-500 hover:ring-1 hover:ring-amber-500/30'
            : 'border-border hover:border-primary/50 hover:ring-1 hover:ring-primary/30'
      )}
    >
      <GDriveImage
        src={imageUrl}
        alt={alt}
        className="w-full h-full object-cover"
      />

      {/* Active badge */}
      {isActive && (
        <div className="absolute top-0 right-0 bg-primary text-white text-[7px] px-0.5 py-px rounded-bl font-medium">
          {t('illustration.active', 'Active')}
        </div>
      )}

      {/* Variant badge */}
      {isVariant && (
        <div className="absolute top-0 left-0 bg-amber-600/80 px-0.5 py-px rounded-br">
          <span className="text-[7px] text-white font-medium">V</span>
        </div>
      )}
    </button>
  );

  return (
    <div className="relative group/thumb">
      {title ? (
        <RichTooltip content={title} size="compact">
          {buttonEl}
        </RichTooltip>
      ) : (
        buttonEl
      )}

      {/* Create Variant hover button */}
      {onCreateVariant && (
        <RichTooltip content={t('illustration.createVariant', 'Create variant')} size="compact">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCreateVariant();
            }}
            className="absolute -top-2 -right-2 w-6 h-6 flex items-center justify-center
                      bg-panel border border-border rounded-full shadow-md
                      hover:bg-highlight-hover
                      opacity-0 group-hover/thumb:opacity-100 transition-opacity z-10"
            aria-label={t('illustration.createVariant', 'Create variant')}
          >
            <Copy className="w-3 h-3 text-text-secondary" />
          </button>
        </RichTooltip>
      )}
    </div>
  );
}

/**
 * Single moment item in the picker — shows title + grouped image rows
 */
function MomentItem({
  moment,
  isOnTimeline,
  onSelect,
  onOpenVariantCreator,
  isGenerating,
  replaceTargetImageUrl,
}: {
  moment: AvailableMoment;
  isOnTimeline: boolean;
  onSelect: (imageUrl: string) => void;
  onOpenVariantCreator?: (moment: AvailableMoment) => void;
  isGenerating?: boolean;
  replaceTargetImageUrl?: string;
}) {
  const { t } = useTranslation();

  // Build image groups from historyImages using shared utility
  const imageGroups = useMemo(() => {
    if (!moment.historyImages || moment.historyImages.length === 0) return [];

    // Convert MomentHistoryImage to HistoryImage shape for groupImagesByBase
    const asHistoryImages: HistoryImage[] = moment.historyImages.map((img) => ({
      id: img.id,
      signedUrl: img.imageUrl,
      storagePath: img.storagePath,
      createdAt: img.createdAt || '',
      isCurrent: img.isCurrent,
      variantOf: img.variantOf,
      variantPrompt: img.variantPrompt,
    }));

    return groupImagesByBase(asHistoryImages, moment.activeStoragePath);
  }, [moment.historyImages, moment.activeStoragePath]);

  const hasHistory = imageGroups.length > 0;
  const totalImages = moment.historyImages?.length ?? 0;

  return (
    <div className="rounded-lg border border-border bg-surface/30 p-2 space-y-2">
      {/* Moment title row */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2 min-w-0">
          <p className="text-xs font-medium text-text-primary truncate">
            {moment.momentTitle}
          </p>
          {totalImages > 1 && (
            <span className="text-[10px] text-text-muted flex-shrink-0">
              ({totalImages})
            </span>
          )}
          {isGenerating && (
            <Loader2 className="w-3 h-3 animate-spin text-primary flex-shrink-0" />
          )}
        </div>
        {isOnTimeline && (
          <RichTooltip content={t('export.timelineEditor.imageOnTimeline', 'Already on timeline')} size="compact">
            <div className="flex-shrink-0 flex items-center gap-1 text-[10px] text-mint-600 dark:text-mint-400">
              <Check className="w-3 h-3" />
            </div>
          </RichTooltip>
        )}
      </div>

      {/* Grouped image rows */}
      {hasHistory ? (
        <div className="space-y-1.5">
          {imageGroups.map((group) => (
            <div key={group.base.id} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
              {/* Base thumbnail */}
              <PickerThumb
                imageUrl={group.base.signedUrl}
                alt={moment.momentTitle}
                isActive={replaceTargetImageUrl
                  ? group.base.signedUrl === replaceTargetImageUrl
                  : group.base.storagePath === moment.activeStoragePath}
                isVariant={false}
                onClick={() => onSelect(group.base.signedUrl)}
                onCreateVariant={onOpenVariantCreator ? () => onOpenVariantCreator(moment) : undefined}
              />

              {/* Variants */}
              {group.variants.map((variant) => (
                <PickerThumb
                  key={variant.id}
                  imageUrl={variant.signedUrl}
                  alt={variant.variantPrompt || 'Variant'}
                  isActive={replaceTargetImageUrl
                    ? variant.signedUrl === replaceTargetImageUrl
                    : variant.storagePath === moment.activeStoragePath}
                  isVariant={true}
                  onClick={() => onSelect(variant.signedUrl)}
                  onCreateVariant={onOpenVariantCreator ? () => onOpenVariantCreator(moment) : undefined}
                  title={variant.variantPrompt}
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        /* Fallback: single thumbnail from moment.imageUrl */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
          <PickerThumb
            imageUrl={moment.imageUrl}
            alt={moment.momentTitle}
            isActive={false}
            isVariant={false}
            onClick={() => onSelect(moment.imageUrl)}
            onCreateVariant={onOpenVariantCreator ? () => onOpenVariantCreator(moment) : undefined}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Section group in the image picker
 */
function SectionGroup({
  sectionName,
  moments,
  existingMomentIds,
  onSelect,
  onOpenVariantCreator,
  isMomentGenerating,
  replaceTargetImageUrl,
}: {
  sectionName: string;
  moments: AvailableMoment[];
  existingMomentIds: Set<string>;
  onSelect: (moment: AvailableMoment) => void;
  onOpenVariantCreator?: (moment: AvailableMoment) => void;
  isMomentGenerating?: (sectionId: string, momentId: string) => boolean;
  replaceTargetImageUrl?: string;
}) {
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-medium text-text-muted uppercase tracking-wide px-1">
        {sectionName}
      </h4>
      <div className="space-y-1.5">
        {moments.map((moment) => (
          <MomentItem
            key={moment.momentId}
            moment={moment}
            isOnTimeline={existingMomentIds.has(moment.momentId)}
            onSelect={(imageUrl) => {
              // Create AvailableMoment with the selected image URL
              onSelect({ ...moment, imageUrl });
            }}
            onOpenVariantCreator={onOpenVariantCreator}
            isGenerating={isMomentGenerating?.(moment.sectionId, moment.momentId)}
            replaceTargetImageUrl={replaceTargetImageUrl}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Modal for picking moment images to add to timeline
 */
export function ImagePickerModal({
  visible,
  onClose,
  availableMoments,
  onSelect,
  existingMomentIds = [],
  onOpenVariantCreator,
  isMomentGenerating,
  title: customTitle,
  replaceTargetImageUrl,
}: ImagePickerModalProps) {
  const { t } = useTranslation();
  const [isClient, setIsClient] = React.useState(false);

  // SSR safety
  React.useEffect(() => {
    setIsClient(true);
  }, []);

  // Group moments by section
  const momentsBySection = useMemo(() => {
    const grouped = new Map<string, AvailableMoment[]>();

    for (const moment of availableMoments) {
      const existing = grouped.get(moment.sectionId) || [];
      existing.push(moment);
      grouped.set(moment.sectionId, existing);
    }

    return grouped;
  }, [availableMoments]);

  // Get unique section names in order
  const sections = useMemo(() => {
    const seen = new Set<string>();
    const result: Array<{ id: string; name: string }> = [];

    for (const moment of availableMoments) {
      if (!seen.has(moment.sectionId)) {
        seen.add(moment.sectionId);
        result.push({ id: moment.sectionId, name: moment.sectionName });
      }
    }

    return result;
  }, [availableMoments]);

  const existingSet = useMemo(() => new Set(existingMomentIds), [existingMomentIds]);

  // Count total images including history
  const totalImages = useMemo(() => {
    return availableMoments.reduce((sum, m) => sum + (m.historyImages?.length || 1), 0);
  }, [availableMoments]);

  if (!visible || !isClient) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={customTitle || t('export.timelineEditor.addImageModal', 'Add Image to Timeline')}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-[10000] animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-panel border border-border rounded-xl shadow-2xl max-w-6xl w-full h-[92vh] flex flex-col m-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-lg font-semibold text-text-primary">
            {customTitle || t('export.timelineEditor.addImage', 'Add Image to Timeline')}
          </h2>
          <RichTooltip content={t('common.close', 'Close')} size="compact">
            <button
              onClick={onClose}
              className="p-2 text-text-muted hover:text-text-primary hover:bg-highlight-hover rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </RichTooltip>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {availableMoments.length === 0 ? (
            <div className="text-center py-12">
              <ImageIcon className="w-12 h-12 text-text-muted mx-auto mb-3" />
              <p className="text-text-muted">
                {t('export.timelineEditor.noImagesAvailable', 'No images available')}
              </p>
              <p className="text-sm text-text-muted mt-1">
                {t(
                  'export.timelineEditor.generateImagesFirst',
                  'Generate moment images first in the Image Composition panel.'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {sections.map((section) => {
                const moments = momentsBySection.get(section.id) || [];
                return (
                  <SectionGroup
                    key={section.id}
                    sectionName={section.name}
                    moments={moments}
                    existingMomentIds={existingSet}
                    onSelect={onSelect}
                    onOpenVariantCreator={onOpenVariantCreator}
                    isMomentGenerating={isMomentGenerating}
                    replaceTargetImageUrl={replaceTargetImageUrl}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-border flex-shrink-0">
          <p className="text-xs text-text-muted">
            {availableMoments.length}{' '}
            {availableMoments.length === 1
              ? t('export.timelineEditor.momentAvailable', 'moment available')
              : t('export.timelineEditor.momentsAvailable', 'moments available')}
            {totalImages > availableMoments.length && (
              <span className="text-text-muted ml-1">
                ({totalImages} {t('export.timelineEditor.totalImages', 'images total')})
              </span>
            )}
          </p>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.cancel', 'Cancel')}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
