/**
 * ImageTopTemplate — Image fills top area, text below.
 * Default split: 60% image / 40% text (configurable via imageSplitPercent).
 *
 * Uses fixed percentage heights (not flexbox) to match the actual EPUB
 * fixed-layout rendering. This ensures the preview accurately shows
 * when text would be clipped in a real eBook reader.
 */

import React from 'react';
import type { TemplateProps } from './index';
import { OverflowDetector } from './OverflowDetector';
import { GDriveImage } from '@/components/shared/GDriveImage';

export function ImageTopTemplate({ page, isEditing, onTextChange }: TemplateProps) {
  const splitPct = page.imageSplitPercent ?? 60;
  const textPct = 100 - splitPct;
  const objectPosition = page.focalPoint
    ? `${page.focalPoint.x}% ${page.focalPoint.y}%`
    : undefined;
  const zoomScale = page.imageZoom ? page.imageZoom / 100 : 1;

  return (
    <div className="relative h-full bg-white">
      {/* Image area: top */}
      <div
        className="absolute top-0 left-0 w-full overflow-hidden bg-white"
        style={{ height: `${splitPct}%` }}
      >
        {page.imageUrl ? (
          <GDriveImage
            src={page.imageUrl}
            alt={page.title ?? ''}
            className="w-full h-full object-cover"
            style={{
              objectPosition,
              transform: zoomScale !== 1 ? `scale(${zoomScale})` : undefined,
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-highlight">
            <span className="text-text-muted text-sm">No image</span>
          </div>
        )}
      </div>

      {/* Text area: bottom */}
      <OverflowDetector
        className="absolute bottom-0 left-0 w-full p-4 flex flex-col justify-center text-justify"
        style={{ height: `${textPct}%` }}
      >
        {page.title && (
          <h2 className="text-base font-bold mb-2 text-gray-900 leading-tight">{page.title}</h2>
        )}
        {isEditing ? (
          <textarea
            value={page.text}
            onChange={(e) => onTextChange?.(e.target.value)}
            className="w-full flex-1 resize-none border-none outline-none text-sm leading-relaxed text-gray-800 bg-transparent"
            placeholder="Enter page text..."
          />
        ) : (
          <p className="text-sm leading-relaxed text-gray-800 whitespace-pre-wrap">{page.text}</p>
        )}
      </OverflowDetector>
    </div>
  );
}
