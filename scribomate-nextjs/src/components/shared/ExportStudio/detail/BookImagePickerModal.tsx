/**
 * BookImagePickerModal Component
 *
 * Modal for selecting an existing book image to assign to a moment.
 * Used when moments are re-extracted and the user wants to reuse
 * previously generated images instead of regenerating.
 *
 * Fetches all images from /api/images/history-batch, groups by section,
 * and shows base images with variant counts.
 *
 * @since Moment Image Reuse Feature
 */

'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, ImageIcon, Check, Loader2, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import type { HistoryImage } from '@/lib/hooks/illustration/useImageHistory';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logging';
import { GDriveImage } from '@/components/shared/GDriveImage';

import { apiFetch } from '@/lib/api/apiFetch';
// =============================================================================
// Types
// =============================================================================

export interface BookImagePickerResult {
  storagePath: string;
  imageUrl: string;
  prompt: string;
  generatedAt: string;
}

interface ChapterInfo {
  id: string;
  name: string;
}

interface BookImagePickerModalProps {
  visible: boolean;
  onClose: () => void;
  bookId: string;
  /** Chapter list for section name lookup */
  chapters: ChapterInfo[];
  /** Callback when an image is selected */
  onSelect: (imageData: BookImagePickerResult) => void;
  /** Whether the selection is being processed */
  isAssigning?: boolean;
}

// =============================================================================
// Sub-Components
// =============================================================================

function ImageThumb({
  image,
  isSelected,
  onClick,
}: {
  image: HistoryImage;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative rounded-lg overflow-hidden border-2 transition-all w-full aspect-video',
        isSelected
          ? 'border-primary ring-2 ring-primary/30'
          : 'border-border hover:border-primary/50'
      )}
    >
      <GDriveImage
        src={image.signedUrl}
        alt="Book image"
        className="w-full h-full object-cover"
      />

      {/* Selection indicator */}
      {isSelected && (
        <div className="absolute top-1 right-1 w-5 h-5 bg-primary rounded-full flex items-center justify-center">
          <Check className="w-3 h-3 text-white" />
        </div>
      )}
    </button>
  );
}

// =============================================================================
// Main Component
// =============================================================================

export function BookImagePickerModal({
  visible,
  onClose,
  bookId,
  chapters,
  onSelect,
  isAssigning = false,
}: BookImagePickerModalProps) {
  const { t } = useTranslation();
  const [isClient, setIsClient] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allImages, setAllImages] = useState<Record<string, HistoryImage[]>>({});
  const [selectedImage, setSelectedImage] = useState<HistoryImage | null>(null);

  useEffect(() => {
    setIsClient(true);
  }, []);

  // Fetch all book images when modal opens
  const fetchImages = useCallback(async () => {
    if (!bookId) return;

    setIsLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({ bookId, unassigned: 'true' });
      const response = await apiFetch(`/api/images/history-batch?${params.toString()}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || 'Failed to fetch images');
      }

      setAllImages(data.moments || {});
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch images';
      logger.error('[BookImagePickerModal] Fetch failed', {
        context: 'BookImagePickerModal.fetchImages',
        metadata: { error: message, bookId },
      });
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [bookId]);

  useEffect(() => {
    if (visible && bookId) {
      fetchImages();
    }
    if (!visible) {
      setSelectedImage(null);
    }
  }, [visible, bookId, fetchImages]);

  // Build section name lookup
  const sectionNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of chapters) {
      map.set(ch.id, ch.name);
    }
    return map;
  }, [chapters]);

  // Group images by section (only base images — variants are adopted automatically)
  const sectionGroups = useMemo(() => {
    const sectionMap = new Map<string, HistoryImage[]>();

    for (const [, images] of Object.entries(allImages)) {
      // API already filters to base-only when unassigned=true,
      // but double-check: skip variants just in case
      const baseImages = images.filter((img) => img.signedUrl && !img.variantOf);
      for (const img of baseImages) {
        const sectionId = img.sectionId;
        if (!sectionId) continue;

        const existing = sectionMap.get(sectionId) || [];
        existing.push(img);
        sectionMap.set(sectionId, existing);
      }
    }

    // Sort images within each section by creation date (newest first)
    for (const [, images] of sectionMap) {
      images.sort((a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }

    // Build ordered section list matching chapters order
    const result: { sectionId: string; sectionName: string; images: HistoryImage[] }[] = [];
    for (const ch of chapters) {
      const images = sectionMap.get(ch.id);
      if (images && images.length > 0) {
        result.push({
          sectionId: ch.id,
          sectionName: sectionNameMap.get(ch.id) || 'Untitled',
          images,
        });
      }
    }

    return result;
  }, [allImages, chapters, sectionNameMap]);

  const totalBaseImages = sectionGroups.reduce((sum, g) => sum + g.images.length, 0);

  // Handle confirm
  const handleConfirm = () => {
    if (!selectedImage) return;
    onSelect({
      storagePath: selectedImage.storagePath,
      imageUrl: selectedImage.signedUrl,
      prompt: selectedImage.prompt || '',
      generatedAt: selectedImage.createdAt,
    });
  };

  if (!visible || !isClient) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('illustration.chooseImage', 'Choose Image')}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-[10000] animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-panel border border-border rounded-xl shadow-2xl max-w-3xl w-full h-[92vh] flex flex-col m-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">
              {t('illustration.chooseImage', 'Choose Image')}
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              {t('illustration.chooseImageHint', 'Select an existing image to assign to this moment')}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-text-muted hover:text-text-primary hover:bg-highlight-hover rounded-lg transition-colors"
            disabled={isAssigning}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Loading */}
          {isLoading && (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          )}

          {/* Error */}
          {error && !isLoading && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <AlertCircle className="w-8 h-8 text-red-500 mb-2" />
              <p className="text-sm text-text-muted mb-2">{error}</p>
              <Button variant="secondary" size="sm" onClick={fetchImages}>
                {t('common.retry', 'Retry')}
              </Button>
            </div>
          )}

          {/* Empty */}
          {!isLoading && !error && totalBaseImages === 0 && (
            <div className="text-center py-12 text-text-muted">
              <ImageIcon className="w-12 h-12 mx-auto mb-2 opacity-50" />
              <p className="text-sm">
                {t('illustration.noBookImages', 'No images available in this book')}
              </p>
              <p className="text-xs mt-1">
                {t('illustration.generateImagesFirst', 'Generate moment images first')}
              </p>
            </div>
          )}

          {/* Image Grid grouped by section */}
          {!isLoading && !error && totalBaseImages > 0 && (
            <div className="space-y-6">
              {sectionGroups.map((section) => (
                <div key={section.sectionId}>
                  <h4 className="text-xs font-medium text-text-muted uppercase tracking-wide px-1 mb-2">
                    {section.sectionName}
                  </h4>
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                    {section.images.map((image) => (
                      <ImageThumb
                        key={image.id}
                        image={image}
                        isSelected={selectedImage?.id === image.id}
                        onClick={() => setSelectedImage(image)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-border flex-shrink-0">
          <p className="text-xs text-text-muted">
            {totalBaseImages} {totalBaseImages === 1
              ? t('illustration.imageAvailable', 'image available')
              : t('illustration.imagesAvailable', 'images available')}
          </p>
          <div className="flex items-center gap-3">
            <Button variant="secondary" onClick={onClose} disabled={isAssigning}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button
              variant="cta"
              onClick={handleConfirm}
              disabled={!selectedImage || isAssigning}
            >
              {isAssigning ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('illustration.assigning', 'Assigning...')}
                </>
              ) : (
                t('illustration.assignImage', 'Assign Image')
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
