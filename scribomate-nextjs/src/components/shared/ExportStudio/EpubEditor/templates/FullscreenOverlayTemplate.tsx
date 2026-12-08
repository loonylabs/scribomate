/**
 * FullscreenOverlayTemplate — Full-page image with semi-transparent text overlay at bottom.
 * Creates dramatic, immersive pages for key story moments.
 *
 * No split adjustment (always 100% image). Supports focal point + zoom.
 */

import React from 'react';
import type { TemplateProps } from './index';
import { OverflowDetector } from './OverflowDetector';
import { GDriveImage } from '@/components/shared/GDriveImage';

export function FullscreenOverlayTemplate({ page, isEditing, onTextChange }: TemplateProps) {
  const objectPosition = page.focalPoint
    ? `${page.focalPoint.x}% ${page.focalPoint.y}%`
    : undefined;
  const zoomScale = page.imageZoom ? page.imageZoom / 100 : 1;

  return (
    <div className="relative h-full bg-gray-900">
      {/* Background image */}
      {page.imageUrl ? (
        <GDriveImage
          src={page.imageUrl}
          alt={page.title ?? ''}
          className="absolute inset-0 w-full h-full object-cover"
          style={{
            objectPosition,
            transform: zoomScale !== 1 ? `scale(${zoomScale})` : undefined,
          }}
        />
      ) : (
        <div className="absolute inset-0 w-full h-full flex items-center justify-center bg-highlight">
          <span className="text-text-muted text-sm">No image</span>
        </div>
      )}

      {/* Text overlay at bottom */}
      <OverflowDetector
        className="absolute bottom-0 left-0 right-0 p-4"
        style={{ background: 'linear-gradient(transparent, rgba(0,0,0,0.75))' }}
      >
        {page.title && (
          <h2 className="text-base font-bold mb-2 text-white leading-tight drop-shadow-md">
            {page.title}
          </h2>
        )}
        {isEditing ? (
          <textarea
            value={page.text}
            onChange={(e) => onTextChange?.(e.target.value)}
            className="w-full resize-none border-none outline-none text-sm leading-relaxed text-white/95 bg-transparent placeholder-white/50"
            rows={3}
            placeholder="Enter page text..."
          />
        ) : (
          <p className="text-sm leading-relaxed text-white/95 drop-shadow-sm whitespace-pre-wrap">
            {page.text}
          </p>
        )}
      </OverflowDetector>
    </div>
  );
}
