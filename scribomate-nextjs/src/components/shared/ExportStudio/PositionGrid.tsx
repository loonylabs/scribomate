/**
 * PositionGrid - 9-grid position picker for text placement
 *
 * Shows a schematic thumbnail preview with a visual indicator
 * of where text will be placed. Each cell is clickable.
 *
 * Reusable for thumbnails, watermarks, or any 9-position layout.
 */

'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { ThumbnailTextPosition, ThumbnailTextSizePreset } from '@/types/series.types';

interface PositionGridProps {
  /** Currently selected position */
  value: ThumbnailTextPosition;
  /** Callback when position changes */
  onChange: (position: ThumbnailTextPosition) => void;
  /** Title text to preview (shown as placeholder line) */
  titlePreview?: string;
  /** Subtitle text to preview (shown as smaller placeholder line) */
  subtitlePreview?: string;
  /** Title color from config (defaults to white) */
  titleColor?: string;
  /** Subtitle color from config (defaults to #CCCCCC) */
  subtitleColor?: string;
  /** Numeric text size in reference pixels — mapped to nearest preset for preview */
  size?: number;
  /** Background config for text box */
  background?: { enabled: boolean; color: string };
  /** Disabled state */
  disabled?: boolean;
}

const POSITIONS: ThumbnailTextPosition[] = [
  'top-left', 'top-center', 'top-right',
  'middle-left', 'middle-center', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right',
];

const POSITION_LABELS: Record<ThumbnailTextPosition, string> = {
  'top-left': 'TL',
  'top-center': 'TC',
  'top-right': 'TR',
  'middle-left': 'ML',
  'middle-center': 'MC',
  'middle-right': 'MR',
  'bottom-left': 'BL',
  'bottom-center': 'BC',
  'bottom-right': 'BR',
};

/** Maps position to CSS alignment classes for the text preview overlay (flex-col container) */
function getAlignmentClasses(position: ThumbnailTextPosition): string {
  const [vertical, horizontal] = position.split('-') as [string, string];
  // flex-col: justify controls vertical (main axis), items controls horizontal (cross axis)
  const vClass = vertical === 'top' ? 'justify-start' : vertical === 'middle' ? 'justify-center' : 'justify-end';
  const hClass = horizontal === 'left' ? 'items-start text-left' : horizontal === 'center' ? 'items-center text-center' : 'items-end text-right';
  return `${vClass} ${hClass}`;
}

/** Map numeric size to nearest preview preset */
const SIZE_THRESHOLDS: Array<{ max: number; preset: ThumbnailTextSizePreset }> = [
  { max: 80, preset: 'small' },
  { max: 112, preset: 'medium' },
  { max: 152, preset: 'large' },
  { max: 200, preset: 'xl' },
  { max: Infinity, preset: 'xxl' },
];

function getPreviewPreset(size: number): ThumbnailTextSizePreset {
  return SIZE_THRESHOLDS.find(t => size <= t.max)?.preset ?? 'large';
}

/** Size → font-size mapping for the tiny preview */
const TITLE_SIZE_MAP: Record<ThumbnailTextSizePreset, string> = {
  small: 'text-[8px]',
  medium: 'text-[10px]',
  large: 'text-[12px]',
  xl: 'text-[14px]',
  xxl: 'text-[16px]',
};
const SUBTITLE_SIZE_MAP: Record<ThumbnailTextSizePreset, string> = {
  small: 'text-[6px]',
  medium: 'text-[8px]',
  large: 'text-[10px]',
  xl: 'text-[12px]',
  xxl: 'text-[14px]',
};

export function PositionGrid({
  value,
  onChange,
  titlePreview,
  subtitlePreview,
  titleColor,
  subtitleColor,
  size = 128,
  background,
  disabled = false,
}: PositionGridProps) {
  const hasText = !!(titlePreview || subtitlePreview);
  const sizePreset = getPreviewPreset(size);

  const bgStyle: React.CSSProperties | undefined =
    background?.enabled
      ? { backgroundColor: background.color + '99' } // ~60% opacity
      : undefined;

  return (
    <div className="space-y-1.5">
      {/* Schematic preview — 16:9 aspect ratio box with text position indicator */}
      <div className="relative w-full aspect-video rounded-lg border border-border bg-gradient-to-br from-gray-700 to-gray-900 overflow-hidden">
        {/* Fake image placeholder lines */}
        <div className="absolute inset-0 flex items-center justify-center opacity-10">
          <div className="w-16 h-16 rounded-full border-2 border-white" />
        </div>

        {/* Text preview overlay */}
        {hasText && (
          <div className={cn('absolute inset-0 flex flex-col p-2', getAlignmentClasses(value))}>
            <div className="max-w-[70%] px-1 rounded-sm" style={bgStyle}>
              {titlePreview && (
                <div
                  className={cn('font-bold leading-tight truncate', TITLE_SIZE_MAP[sizePreset])}
                  style={{ color: titleColor || '#FFFFFF' }}
                >
                  {titlePreview}
                </div>
              )}
              {subtitlePreview && (
                <div
                  className={cn('leading-tight truncate mt-0.5', SUBTITLE_SIZE_MAP[sizePreset])}
                  style={{ color: subtitleColor || '#CCCCCC' }}
                >
                  {subtitlePreview}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3x3 Grid buttons */}
      <div className="grid grid-cols-3 gap-1">
        {POSITIONS.map((pos) => (
          <RichTooltip key={pos} content={pos} size="compact">
            <button
              onClick={() => onChange(pos)}
              disabled={disabled}
              className={cn(
                'py-1 text-[10px] font-medium rounded transition-colors',
                pos === value
                  ? 'bg-violet-500 text-white'
                  : 'bg-surface text-text-muted hover:bg-highlight-hover hover:text-text-primary',
                disabled && 'opacity-50 cursor-not-allowed'
              )}
            >
              {POSITION_LABELS[pos]}
            </button>
          </RichTooltip>
        ))}
      </div>
    </div>
  );
}
