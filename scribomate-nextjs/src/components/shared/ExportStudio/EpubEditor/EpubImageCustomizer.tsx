/**
 * EpubImageCustomizer — Controls for per-page image customization.
 *
 * Three controls:
 * 1. Split Ratio Slider (30-70%) — Image/text area division
 * 2. Focal Point Picker — Which part of the image is visible
 * 3. Zoom Slider (30-200%) — Zoom in/out on the image
 *
 * Hidden for text-only template (no image area).
 *
 * @since EPUB Image Customization v1.0
 */

'use client';

import React, { useCallback } from 'react';
import { RotateCcw } from 'lucide-react';
import type { EpubPage, EpubPageTemplate } from '@/shared/types/tti.layout.types';
import { PositionPicker } from '@/components/shared/ExportStudio/TimelineEditor/components/PositionPicker';
import { IconButton } from '@/components/design-system/IconButton';
import { useTranslation } from 'react-i18next';

export interface EpubImageCustomizerProps {
  page: EpubPage;
  onSplitChange: (percent: number) => void;
  onFocalPointChange: (fp: { x: number; y: number }) => void;
  onZoomChange: (zoom: number) => void;
  onReset: () => void;
}

/** Templates that have a meaningful image/text split axis */
const SPLIT_TEMPLATES: EpubPageTemplate[] = ['image-top', 'image-bottom', 'image-left'];

/** Default split per template */
const DEFAULT_SPLIT: Record<string, number> = {
  'image-top': 60,
  'image-bottom': 60,
  'image-left': 45,
};

export function EpubImageCustomizer({
  page,
  onSplitChange,
  onFocalPointChange,
  onZoomChange,
  onReset,
}: EpubImageCustomizerProps) {
  const { t } = useTranslation();

  const template = page.template;
  const hasSplitControl = SPLIT_TEMPLATES.includes(template);
  const defaultSplit = DEFAULT_SPLIT[template] ?? 60;

  const splitPct = page.imageSplitPercent ?? defaultSplit;
  const textPct = 100 - splitPct;
  const focalPoint = page.focalPoint ?? { x: 50, y: 50 };
  const zoom = page.imageZoom ?? 100;

  // Convert focal point to PositionPicker coordinate system (-1..+1)
  const pickerPos = {
    x: (focalPoint.x / 50) - 1,
    y: (focalPoint.y / 50) - 1,
  };

  const handlePickerChange = useCallback(
    (pos: { x: number; y: number }) => {
      onFocalPointChange({
        x: Math.round((pos.x + 1) * 50),
        y: Math.round((pos.y + 1) * 50),
      });
    },
    [onFocalPointChange]
  );

  const hasCustomization =
    page.imageSplitPercent !== undefined ||
    page.focalPoint !== undefined ||
    page.imageZoom !== undefined;

  return (
    <div className="space-y-3">
      {/* Header with reset */}
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-text-secondary">
          {t('export.epub.imageCustomization', 'Image Settings')}
        </p>
        {hasCustomization && (
          <IconButton
            onClick={onReset}
            size="sm"
            aria-label={t('export.epub.resetImage', 'Reset image settings')}
            title={t('export.epub.resetImage', 'Reset image settings')}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </IconButton>
        )}
      </div>

      {/* Split Ratio Slider */}
      {hasSplitControl && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] text-text-muted">
              {t('export.epub.splitRatio', 'Split')}
            </label>
            <span className="text-[11px] font-mono text-text-muted">
              {t('export.epub.splitLabel', 'Image {{img}}% / Text {{txt}}%', {
                img: splitPct,
                txt: textPct,
              })}
            </span>
          </div>
          <input
            type="range"
            min={30}
            max={70}
            value={splitPct}
            onChange={(e) => onSplitChange(Number(e.target.value))}
            className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-violet-500 bg-highlight"
          />
        </div>
      )}

      {/* Focal Point Picker */}
      {page.imageUrl && (
        <div>
          <label className="text-[11px] text-text-muted mb-1 block">
            {t('export.epub.focalPoint', 'Focal Point')}
          </label>
          <PositionPicker
            position={pickerPos}
            onChange={handlePickerChange}
            imageUrl={page.imageUrl}
          />
        </div>
      )}

      {/* Zoom Slider */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-[11px] text-text-muted">
            {t('export.epub.zoom', 'Zoom')}
          </label>
          <span className="text-[11px] font-mono text-text-muted">{zoom}%</span>
        </div>
        <input
          type="range"
          min={100}
          max={300}
          step={5}
          value={zoom}
          onChange={(e) => onZoomChange(Number(e.target.value))}
          className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-violet-500 bg-highlight"
        />
        <div className="flex justify-between text-[9px] text-text-muted mt-0.5">
          <span>100%</span>
          <span>200%</span>
          <span>300%</span>
        </div>
      </div>
    </div>
  );
}
