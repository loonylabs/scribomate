/**
 * ThumbnailGalleryStrip - Horizontal thumbnail gallery for tablet/mobile.
 *
 * Scrollable horizontally, each item ~80px tall. Mirrors GalleryRail logic.
 */

'use client';

import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Star, Trash2, Plus, Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import type { ThumbnailData } from '@/types/series.types';

interface ThumbnailGalleryStripProps {
  thumbnails: ThumbnailData[];
  activeIndex: number;
  onSelect: (index: number) => void;
  onDelete?: (generatedAt: string) => void;
  onCreateNew?: () => void;
  disabled?: boolean;
  className?: string;
  /** Filename prefix for the per-item download button (without `.png`). */
  downloadFilenamePrefix?: string;
}

export function ThumbnailGalleryStrip({
  thumbnails,
  activeIndex,
  onSelect,
  onDelete,
  onCreateNew,
  disabled,
  className,
  downloadFilenamePrefix,
}: ThumbnailGalleryStripProps) {
  const { t } = useTranslation();

  if (thumbnails.length === 0 && !onCreateNew) return null;

  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <div className="flex gap-2 p-2 min-w-min">
        {thumbnails.map((thumb, index) => (
          <ThumbnailStripItem
            key={thumb.generatedAt}
            thumb={thumb}
            index={index}
            isActive={index === activeIndex}
            onClick={() => onSelect(index)}
            onDelete={onDelete ? () => onDelete(thumb.generatedAt) : undefined}
            downloadFilenamePrefix={downloadFilenamePrefix}
          />
        ))}

        {onCreateNew && (
          <button
            onClick={onCreateNew}
            disabled={disabled}
            title={t('export.newThumbnailTooltip', 'Generate a new thumbnail (new prompt + image)')}
            className={cn(
              'shrink-0 h-20 aspect-video rounded-lg border-2 border-dashed border-border',
              'flex flex-col items-center justify-center gap-0.5',
              'text-text-muted hover:text-violet-400 hover:border-violet-500/50',
              'hover:bg-violet-500/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
            )}
          >
            <Plus className="h-4 w-4" />
            <span className="text-[10px]">{t('export.newThumbnail', 'New')}</span>
          </button>
        )}
      </div>
    </div>
  );
}

interface ThumbnailStripItemProps {
  thumb: ThumbnailData;
  index: number;
  isActive: boolean;
  onClick: () => void;
  onDelete?: () => void;
  downloadFilenamePrefix?: string;
}

function ThumbnailStripItem({
  thumb,
  index,
  isActive,
  onClick,
  onDelete,
  downloadFilenamePrefix,
}: ThumbnailStripItemProps) {
  const { t } = useTranslation();

  // Hoist the MediaRef so both the rendered image AND the download button
  // share the same blob-cache entry. Two acquire() calls are fine — the
  // shared blobCache is ref-counted.
  const mediaRef = useMemo(
    () => mediaRefFromProxyUrl(thumb.imageUrl, 'section-image'),
    [thumb.imageUrl],
  );
  const { blobUrl } = useGDriveMedia(mediaRef);

  const downloadFilename = `${(downloadFilenamePrefix || 'thumbnail')
    .replace(/\s+/g, '-')
    .toLowerCase()}-${index + 1}.png`;

  return (
    <div
      onClick={onClick}
      className={cn(
        'relative group rounded-lg border overflow-hidden cursor-pointer transition-all shrink-0',
        'h-20 aspect-video',
        isActive
          ? 'border-violet-500 ring-2 ring-violet-500/30'
          : 'border-border hover:border-violet-500/50',
      )}
    >
      <GDriveImage mediaRef={mediaRef} alt="" className="w-full h-full object-cover" />
      {isActive && (
        <div className="absolute top-1 left-1 bg-violet-500 text-white rounded-full p-0.5">
          <Star className="h-2.5 w-2.5 fill-current" />
        </div>
      )}

      <div className="absolute top-1 right-1 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {blobUrl && (
          <a
            href={blobUrl}
            download={downloadFilename}
            onClick={(e) => e.stopPropagation()}
            className="bg-violet-500/80 text-white rounded-full p-0.5 hover:bg-violet-600"
            title={t('common.download', 'Download')}
            aria-label={t('common.download', 'Download')}
          >
            <Download className="h-2.5 w-2.5" />
          </a>
        )}
        {onDelete && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="bg-red-500/80 text-white rounded-full p-0.5 hover:bg-red-600"
            title={t('common.delete', 'Delete')}
            aria-label={t('common.delete', 'Delete')}
          >
            <Trash2 className="h-2.5 w-2.5" />
          </button>
        )}
      </div>
    </div>
  );
}
