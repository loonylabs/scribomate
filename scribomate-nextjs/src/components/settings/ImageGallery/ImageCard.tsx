'use client';

/**
 * ImageCard Component
 *
 * Displays a single generated image with metadata, expiration info,
 * and download functionality.
 *
 * @since Image Lifecycle Management Feature
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Info, User, BookOpen, ImageIcon } from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { ExpirationBadge } from '@/components/shared/ExpirationBadge';
import type { GalleryImage } from '@/lib/api/schemas/settings.schema';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';

export interface ImageCardProps {
  /** Image data from API */
  image: GalleryImage;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Get icon for export type
 */
function getExportTypeIcon(exportType: string) {
  switch (exportType) {
    case 'character-image':
      return <User className="w-3.5 h-3.5" />;
    case 'section-image':
      return <BookOpen className="w-3.5 h-3.5" />;
    default:
      return <ImageIcon className="w-3.5 h-3.5" />;
  }
}

/**
 * Get label for export type
 */
function getExportTypeLabel(exportType: string, t: (key: string, fallback: string) => string) {
  switch (exportType) {
    case 'character-image':
      return t('settings.images.type.character', 'Character');
    case 'section-image':
      return t('settings.images.type.section', 'Section');
    default:
      return t('settings.images.type.image', 'Image');
  }
}

/**
 * ImageCard displays a single generated image with metadata
 */
export function ImageCard({ image, className }: ImageCardProps) {
  const { t } = useTranslation();
  const [showDetails, setShowDetails] = useState(false);
  const [imageError, setImageError] = useState(false);

  // Handle download
  const handleDownload = async () => {
    try {
      const response = await fetch(image.signedUrl);
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      // Generate filename from metadata
      const extension = image.storagePath.split('.').pop() || 'png';
      const typeName = image.exportType.replace('-image', '');
      const timestamp = new Date(image.createdAt).toISOString().slice(0, 10);
      link.download = `${typeName}-${timestamp}.${extension}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch {
      // Fallback: open in new tab
      window.open(image.signedUrl, '_blank');
    }
  };

  // Format date
  const createdDate = new Date(image.createdAt).toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div
      className={cn(
        'group relative bg-panel border border-border rounded-xl overflow-hidden transition-all duration-300 hover:border-violet-500/30 hover:shadow-lg',
        className
      )}
    >
      {/* Image Container */}
      <div className="relative aspect-square bg-highlight">
        {image.signedUrl && !imageError ? (
          <GDriveImage
            src={image.signedUrl}
            alt={image.metadata?.momentTitle || image.metadata?.characterName || 'Generated image'}
            className="absolute inset-0 w-full h-full object-cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-text-muted">
            <ImageIcon className="w-12 h-12 opacity-50" />
          </div>
        )}

        {/* Hover Overlay */}
        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <IconButton
            onClick={handleDownload}
            aria-label={t('settings.images.download', 'Download')}
            styleMode="tinted"
            size="md"
            variant="cta"
          >
            <Download className="w-4 h-4" />
          </IconButton>
          <IconButton
            onClick={() => setShowDetails(!showDetails)}
            aria-label={t('settings.images.details', 'Details')}
            styleMode="tinted"
            size="md"
            variant="info"
          >
            <Info className="w-4 h-4" />
          </IconButton>
        </div>

        {/* Type Badge */}
        <div className="absolute top-2 left-2">
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium bg-black/60 text-white backdrop-blur-sm">
            {getExportTypeIcon(image.exportType)}
            {getExportTypeLabel(image.exportType, t)}
          </span>
        </div>

        {/* Expiration Badge */}
        <div className="absolute top-2 right-2">
          <ExpirationBadge expiresAt={image.expiresAt} compact />
        </div>
      </div>

      {/* Info Section */}
      <div className="p-3">
        {/* Title / Name */}
        <h3 className="font-medium text-text-primary text-sm truncate">
          {image.metadata?.momentTitle ||
            image.metadata?.characterName ||
            getExportTypeLabel(image.exportType, t)}
        </h3>

        {/* Book Name */}
        <p className="text-xs text-text-muted truncate mt-0.5">{image.bookTitle}</p>

        {/* Date */}
        <p className="text-xs text-text-muted mt-1">{createdDate}</p>
      </div>

      {/* Details Panel */}
      {showDetails && (
        <div className="absolute inset-0 bg-panel/95 backdrop-blur-sm p-4 overflow-y-auto z-10">
          <button
            onClick={() => setShowDetails(false)}
            className="absolute top-2 right-2 text-text-muted hover:text-text-primary"
          >
            ✕
          </button>

          <h4 className="font-medium text-text-primary text-sm mb-3">
            {t('settings.images.detailsTitle', 'Image Details')}
          </h4>

          <dl className="space-y-2 text-xs">
            <div>
              <dt className="text-text-muted">{t('settings.images.book', 'Book')}</dt>
              <dd className="text-text-primary">{image.bookTitle}</dd>
            </div>

            <div>
              <dt className="text-text-muted">{t('settings.images.type', 'Type')}</dt>
              <dd className="text-text-primary">{getExportTypeLabel(image.exportType, t)}</dd>
            </div>

            <div>
              <dt className="text-text-muted">{t('settings.images.created', 'Created')}</dt>
              <dd className="text-text-primary">{createdDate}</dd>
            </div>

            {image.metadata?.model && (
              <div>
                <dt className="text-text-muted">{t('settings.images.model', 'Model')}</dt>
                <dd className="text-text-primary">{image.metadata.model}</dd>
              </div>
            )}

            {image.metadata?.prompt && (
              <div>
                <dt className="text-text-muted">{t('settings.images.prompt', 'Prompt')}</dt>
                <dd className="text-text-secondary text-[11px] leading-relaxed max-h-24 overflow-y-auto">
                  {image.metadata.prompt}
                </dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </div>
  );
}

export default ImageCard;
