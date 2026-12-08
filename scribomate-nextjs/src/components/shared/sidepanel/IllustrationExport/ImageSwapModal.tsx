/**
 * ImageSwapModal - Modal for swapping images from history
 *
 * Displays all images grouped by base/variant relationship,
 * with the currently active image marked but not selectable.
 * User selects any non-active image to swap to.
 *
 * Uses shared `groupImagesByBase` utility to correctly handle
 * cases where a variant is the active image (traces back to true base).
 *
 * @since Image Swap Feature
 * @updated Image Variant Feature - grouped display
 * @updated Image Grouping Fix - shared utility, active marker
 */

'use client';

import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Check, Loader2, AlertCircle, ImageIcon, Trash2 } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { useImageHistory, type HistoryImage } from '@/lib/hooks/illustration/useImageHistory';
import { groupImagesByBase } from '@/lib/utils/imageGrouping';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';

// =============================================================================
// Types
// =============================================================================

export interface ImageSwapData {
  storagePath: string;
  imageUrl: string;
  prompt: string;
  generatedAt: string;
}

export interface ImageSwapModalProps {
  /** Whether modal is open */
  isOpen: boolean;
  /** Close handler */
  onClose: () => void;
  /** Current image URL being displayed */
  currentImageUrl: string;
  /** Title for the modal header */
  title: string;
  /** Book ID */
  bookId: string;
  /** Entity type */
  entityType: 'character' | 'moment';
  /** Entity ID (character ID or moment ID) */
  entityId: string;
  /** Section ID (required for moments) */
  sectionId?: string;
  /** Outfit ID (if applicable, to filter character history) */
  outfitId?: string;
  /** Aspect ratio to display images in */
  aspectRatio?: string;
  /** Callback when image is swapped */
  onSwap: (imageData: ImageSwapData) => void;
  /** Callback to delete a variant image by job ID */
  onDeleteVariant?: (jobId: string) => Promise<{ success: boolean }>;
  /** Whether swap is in progress */
  isSwapping?: boolean;
}

// =============================================================================
// Component
// =============================================================================

export function ImageSwapModal({
  isOpen,
  onClose,
  currentImageUrl,
  title,
  bookId,
  entityType,
  entityId,
  sectionId,
  outfitId,
  aspectRatio = '1:1',
  onSwap,
  onDeleteVariant,
  isSwapping = false,
}: ImageSwapModalProps) {
  const { t } = useTranslation();
  const [selectedImage, setSelectedImage] = useState<HistoryImage | null>(null);

  // Helper: Get Tailwind aspect ratio class
  const getAspectRatioClass = (ratio: string) => {
    switch (ratio) {
      case '16:9': return 'aspect-video';
      case '9:16': return 'aspect-[9/16]';
      case '4:3': return 'aspect-[4/3]';
      case '3:4': return 'aspect-[3/4]';
      case '1:1':
      default: return 'aspect-square';
    }
  };

  const ratioClass = getAspectRatioClass(aspectRatio);

  // Fetch image history when modal is open
  const { images: rawImages, isLoading, error, refetch } = useImageHistory({
    bookId,
    entityType,
    entityId,
    enabled: isOpen,
  });

  // Filter images by outfitId if provided (for character outfits)
  const images = useMemo(() => {
    if (entityType !== 'character') return rawImages;
    // For characters: filter to only show images that belong to the active outfit.
    // If outfitId is 'standard', include images with undefined outfitId (legacy).
    return rawImages.filter(img => 
      img.outfitId === outfitId || 
      (outfitId === 'standard' && !img.outfitId)
    );
  }, [rawImages, entityType, outfitId]);

  // Reset selection when modal closes
  React.useEffect(() => {
    if (!isOpen) {
      setSelectedImage(null);
    }
  }, [isOpen]);

  // Group ALL images (including current) using shared utility
  const { currentStoragePath, imageGroups, hasMultipleImages } = useMemo(() => {
    const current = images.find((img) => img.isCurrent);
    const activePath = current?.storagePath;

    // Use ALL images (don't filter out current) — active image shown in-row with marker
    const groups = groupImagesByBase(images, activePath);

    return {
      currentStoragePath: activePath,
      imageGroups: groups,
      hasMultipleImages: images.length > 1,
    };
  }, [images]);

  // Don't render if not open
  if (!isOpen) return null;

  // Handle swap confirmation
  const handleConfirm = () => {
    if (!selectedImage) return;

    onSwap({
      storagePath: selectedImage.storagePath,
      imageUrl: selectedImage.signedUrl,
      prompt: selectedImage.prompt || '',
      generatedAt: selectedImage.createdAt,
    });
  };

  // Handle delete for an image in history
  const handleDeleteImage = async (img: HistoryImage, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onDeleteVariant) return;

    const result = await onDeleteVariant(img.id);
    if (result.success) {
      // Deselect if deleted image was selected
      if (selectedImage?.id === img.id) {
        setSelectedImage(null);
      }
      // Refetch history
      await refetch();
    }
  };

  // Render a single image thumbnail
  const renderImageThumb = (img: HistoryImage, isVariant: boolean = false) => {
    const isActive = img.storagePath === currentStoragePath;

    return (
      <div key={img.id} className="relative group/thumb flex-shrink-0 w-32 sm:w-48 md:w-80">
        <button
          onClick={() => {
            if (!isActive) setSelectedImage(img);
          }}
          disabled={isActive}
          className={cn(
            'relative rounded-lg overflow-hidden border-2 transition-all w-full',
            ratioClass,
            isActive
              ? 'border-primary ring-2 ring-primary/30 opacity-60 cursor-default'
              : selectedImage?.id === img.id
                ? 'border-primary ring-2 ring-primary/30'
                : isVariant
                  ? 'border-amber-500/40 hover:border-amber-500'
                  : 'border-border hover:border-primary/50'
          )}
        >
          <GDriveImage
            src={img.signedUrl}
            alt={isVariant ? `Variant` : `Image`}
            className="w-full h-full object-cover"
          />

          {/* Active badge */}
          {isActive && (
            <div className="absolute top-0.5 right-0.5 bg-primary text-white text-[8px] px-1 py-px rounded font-medium">
              {t('illustration.active', 'Active')}
            </div>
          )}

          {/* Selection indicator */}
          {!isActive && selectedImage?.id === img.id && (
            <div className="absolute top-0.5 right-0.5 w-4 h-4 bg-primary rounded-full flex items-center justify-center">
              <Check className="w-2.5 h-2.5 text-white" />
            </div>
          )}

          {/* Variant badge */}
          {isVariant && (
            <div className="absolute top-0.5 left-0.5 bg-amber-600/80 px-1 py-px rounded">
              <span className="text-[8px] text-white font-medium">V</span>
            </div>
          )}
        </button>

        {/* Delete button - hover overlay */}
        {onDeleteVariant && !isActive && (
          <button
            onClick={(e) => handleDeleteImage(img, e)}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 flex items-center justify-center
                       bg-panel border border-border rounded-full shadow-md
                       hover:bg-danger/10 hover:border-danger/40
                       opacity-0 group-hover/thumb:opacity-100 transition-opacity z-10"
            aria-label={t('illustration.deleteImage', 'Delete image')}
          >
            <Trash2 className="w-2.5 h-2.5 text-danger" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-panel border border-border rounded-xl shadow-xl max-w-5xl w-full h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-text-primary truncate min-w-0 flex-1">
            {t('illustration.swapImageTitle', 'Swap Image')}: {title}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-highlight-hover transition-colors flex-shrink-0"
            disabled={isSwapping}
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* History - Grouped by base/variant */}
          <div>
            <h3 className="text-sm font-medium text-text-secondary mb-2">
              {t('illustration.imageHistory', 'History')} ({images.length})
            </h3>

            {/* Loading State */}
            {isLoading && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            )}

            {/* Error State */}
            {error && !isLoading && (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <AlertCircle className="w-8 h-8 text-danger mb-2" />
                <p className="text-sm text-text-muted mb-2">{error}</p>
                <Button variant="secondary" size="sm" onClick={refetch}>
                  {t('common.retry', 'Retry')}
                </Button>
              </div>
            )}

            {/* Empty State */}
            {!isLoading && !error && images.length === 0 && (
              <div className="text-center py-8 text-text-muted">
                <ImageIcon className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p className="text-sm">
                  {t('illustration.noAlternativeImages', 'No alternative images available')}
                </p>
                <p className="text-xs mt-1">
                  {t('illustration.generateMoreToSwap', 'Generate more images to swap between them')}
                </p>
              </div>
            )}

            {/* Grouped Image Rows */}
            {!isLoading && !error && images.length > 0 && (
              <div className="space-y-3">
                {imageGroups.map((group) => (
                  <div
                    key={group.base.id}
                    className="rounded-lg border border-border bg-surface/30 p-2"
                  >
                    {/* Row: Base image + variants horizontally */}
                    <div className="flex items-start gap-2 flex-wrap">
                      {/* Base image */}
                      {renderImageThumb(group.base, false)}

                      {/* Variants */}
                      {group.variants.length > 0 && (
                        <>
                          {/* Separator */}
                          <div className="w-px h-10 bg-border self-center flex-shrink-0" />

                          {/* Variant thumbnails */}
                          {group.variants.map((variant) =>
                            renderImageThumb(variant, true)
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-border">
          <Button variant="secondary" onClick={onClose} disabled={isSwapping}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="cta"
            onClick={handleConfirm}
            disabled={!selectedImage || isSwapping}
          >
            {isSwapping ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t('illustration.swapping', 'Swapping...')}
              </>
            ) : (
              t('illustration.selectImage', 'Select Image')
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default ImageSwapModal;
