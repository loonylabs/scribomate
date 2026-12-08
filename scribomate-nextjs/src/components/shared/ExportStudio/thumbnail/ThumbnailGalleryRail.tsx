/**
 * ThumbnailGalleryRail - Vertical thumbnail gallery for desktop (xl+).
 *
 * Sticky left column. Each item shows a thumbnail with active highlight + delete on hover.
 * Renders a "+ New" CTA at the bottom that triggers the create-new flow.
 */

'use client';

import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Star, Trash2, Plus, Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { THUMBNAIL_PRESETS } from '@/lib/config/thumbnail';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import type { ThumbnailData } from '@/types/series.types';

interface ThumbnailGalleryRailProps {
  thumbnails: ThumbnailData[];
  activeIndex: number;
  onSelect: (index: number) => void;
  onDelete?: (generatedAt: string) => void;
  onCreateNew?: () => void;
  disabled?: boolean;
  /** Filename prefix for the per-item download button (without `.png`). */
  downloadFilenamePrefix?: string;
}

export function ThumbnailGalleryRail({
  thumbnails,
  activeIndex,
  onSelect,
  onDelete,
  onCreateNew,
  disabled,
  downloadFilenamePrefix,
}: ThumbnailGalleryRailProps) {
  const { t } = useTranslation();

  return (
    <div className="w-full flex flex-col gap-2 p-2">
      {thumbnails.map((thumb, index) => (
        <ThumbnailRailItem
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
            'aspect-video rounded-lg border-2 border-dashed border-border',
            'flex flex-col items-center justify-center gap-1',
            'text-text-muted hover:text-violet-400 hover:border-violet-500/50',
            'hover:bg-violet-500/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
          )}
        >
          <Plus className="h-5 w-5" />
          <span className="text-[10px]">{t('export.newThumbnail', 'New')}</span>
        </button>
      )}
    </div>
  );
}

interface ThumbnailRailItemProps {
  thumb: ThumbnailData;
  index: number;
  isActive: boolean;
  onClick: () => void;
  onDelete?: () => void;
  downloadFilenamePrefix?: string;
}

function ThumbnailRailItem({
  thumb,
  index,
  isActive,
  onClick,
  onDelete,
  downloadFilenamePrefix,
}: ThumbnailRailItemProps) {
  const { t } = useTranslation();
  const presetLabel = thumb.presetId
    ? THUMBNAIL_PRESETS.find((p) => p.id === thumb.presetId)?.label || thumb.aspectRatio
    : thumb.aspectRatio;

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
        'relative group rounded-lg border overflow-hidden cursor-pointer transition-all',
        isActive
          ? 'border-violet-500 ring-2 ring-violet-500/30'
          : 'border-border hover:border-violet-500/50',
      )}
    >
      <GDriveImage mediaRef={mediaRef} alt="" className="w-full aspect-video object-cover" />

      {isActive && (
        <div className="absolute top-1 left-1 bg-violet-500 text-white rounded-full p-0.5">
          <Star className="h-3 w-3 fill-current" />
        </div>
      )}

      <div className="absolute bottom-1 left-1 bg-black/60 text-white text-[9px] px-1 py-0.5 rounded">
        {presetLabel}
      </div>

      {/* Hover actions: download (left) + delete (right) */}
      <div className="absolute top-1 right-1 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {blobUrl && (
          <a
            href={blobUrl}
            download={downloadFilename}
            onClick={(e) => e.stopPropagation()}
            className="bg-violet-500/80 text-white rounded-full p-1 hover:bg-violet-600"
            title={t('common.download', 'Download')}
            aria-label={t('common.download', 'Download')}
          >
            <Download className="h-3 w-3" />
          </a>
        )}
        {onDelete && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="bg-red-500/80 text-white rounded-full p-1 hover:bg-red-600"
            title={t('common.delete', 'Delete')}
            aria-label={t('common.delete', 'Delete')}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}
