/**
 * ThumbnailComposeTab - Controls panel for thumbnail compose mode.
 *
 * Pure controls — the live preview lives in the Stage upstream. Compose state
 * (overlay preset, color, opacity, image transform) is lifted to the parent
 * modal so Stage and the high-res export can both consume it.
 */

'use client';

import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageIcon, Layers, Palette, ZoomIn, Move } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { type ImageReferenceSelection } from '@/components/shared/ImagePicker';
import { cn } from '@/lib/utils';
import {
  OVERLAY_PRESETS,
  getOverlayPreset,
  type OverlayPresetId,
} from '@/lib/config/thumbnail';
import type { ThumbnailTextConfig } from '@/types/series.types';
import {
  DEFAULT_IMAGE_TRANSFORM,
  type ImageTransform,
} from './thumbnail/composeCanvas';

interface ThumbnailComposeTabProps {
  /** Selected base image — owned by parent so Stage can render the live preview */
  selectedImage: ImageReferenceSelection | null;
  /** Open the base-image picker */
  onRequestPickImage: () => void;

  /** Lifted overlay state */
  overlayPresetId: OverlayPresetId | null;
  onChangeOverlayPresetId: (id: OverlayPresetId | null) => void;
  overlayColor: string;
  onChangeOverlayColor: (color: string) => void;
  overlayOpacity: number;
  onChangeOverlayOpacity: (opacity: number) => void;
  imageTransform: ImageTransform;
  onChangeImageTransform: (transform: ImageTransform) => void;

  /** Shared text config (compose locks position via preset) */
  textConfig: ThumbnailTextConfig;
  onTextConfigChange: (config: ThumbnailTextConfig) => void;

  /** Trigger the compose action (parent renders the high-res image and submits) */
  onSubmitCompose: () => void;
  /** Disable while busy */
  disabled?: boolean;
  /** Disable Create button (e.g. while base image is loading) */
  composeDisabled?: boolean;
  /** Hide the inline Create button (when parent moves it to the modal footer) */
  hideComposeButton?: boolean;
}

export function ThumbnailComposeTab({
  selectedImage,
  onRequestPickImage,
  overlayPresetId,
  onChangeOverlayPresetId,
  overlayColor,
  onChangeOverlayColor,
  overlayOpacity,
  onChangeOverlayOpacity,
  imageTransform,
  onChangeImageTransform,
  textConfig,
  onTextConfigChange,
  onSubmitCompose,
  disabled = false,
  composeDisabled = false,
  hideComposeButton = false,
}: ThumbnailComposeTabProps) {
  const { t } = useTranslation();

  /** Apply preset defaults when a new preset is selected */
  const handlePresetSelect = useCallback(
    (presetId: OverlayPresetId | null) => {
      onChangeOverlayPresetId(presetId);
      if (!presetId) return;

      const preset = getOverlayPreset(presetId);
      if (!preset) return;

      onChangeOverlayColor(preset.defaults.overlayColor);
      onChangeOverlayOpacity(preset.defaults.overlayOpacity);

      onTextConfigChange({
        ...textConfig,
        position: preset.textPosition,
        titleColor: preset.defaults.titleColor,
        subtitleColor: preset.defaults.subtitleColor,
      });
    },
    [onChangeOverlayPresetId, onChangeOverlayColor, onChangeOverlayOpacity, onTextConfigChange, textConfig],
  );

  return (
    <div className="space-y-4 min-w-0">
      {/* "No image" hint when none selected (Stage hosts the big drop hero) */}
      {!selectedImage && (
        <div className="rounded-lg border border-dashed border-border bg-surface/50 px-3 py-2 text-center">
          <p className="text-xs text-text-muted">
            {t('export.compose.pickImageFirst', 'Pick a base image to start composing.')}
          </p>
          <button
            onClick={onRequestPickImage}
            disabled={disabled}
            className="mt-1 text-xs text-violet-400 hover:text-violet-300 font-medium disabled:opacity-50"
          >
            {t('export.compose.selectImage', 'Select Image')}
          </button>
        </div>
      )}

      {/* Layout Presets */}
      <div className="space-y-2 min-w-0">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-text-muted" />
          <span className="text-sm text-text-secondary">
            {t('export.compose.layout', 'Layout')}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5 min-w-0">
          <button
            onClick={() => handlePresetSelect(null)}
            disabled={disabled}
            className={cn(
              'px-2.5 py-1 text-xs rounded-full border transition-colors',
              overlayPresetId === null
                ? 'bg-violet-500/20 border-violet-500/40 text-violet-400 font-medium'
                : 'border-border text-text-secondary hover:bg-highlight-hover',
            )}
          >
            {t('common.none', 'None')}
          </button>
          {OVERLAY_PRESETS.map((preset) => (
            <button
              key={preset.id}
              onClick={() => handlePresetSelect(overlayPresetId === preset.id ? null : preset.id)}
              disabled={disabled}
              className={cn(
                'px-2.5 py-1 text-xs rounded-full border transition-colors',
                overlayPresetId === preset.id
                  ? 'bg-violet-500/20 border-violet-500/40 text-violet-400 font-medium'
                  : 'border-border text-text-secondary hover:bg-highlight-hover',
              )}
              title={preset.descriptionEn}
            >
              {t(`export.overlay.${preset.id}`, preset.labelEn)}
            </button>
          ))}
        </div>
      </div>

      {/* Overlay Color & Opacity (only when preset selected) */}
      {overlayPresetId && (
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <Palette className="h-3.5 w-3.5 text-text-muted" />
            <input
              type="color"
              value={overlayColor}
              onChange={(e) => onChangeOverlayColor(e.target.value)}
              disabled={disabled}
              className="w-7 h-7 rounded border border-border cursor-pointer"
            />
            <span className="text-xs text-text-muted font-mono">{overlayColor}</span>
          </div>
          <div className="flex items-center gap-2 flex-1 min-w-[140px]">
            <span className="text-xs text-text-secondary shrink-0">
              {t('export.compose.opacity', 'Opacity')}:
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(overlayOpacity * 100)}
              onChange={(e) => onChangeOverlayOpacity(Number(e.target.value) / 100)}
              disabled={disabled}
              className="flex-1 min-w-0 accent-violet-500"
            />
            <span className="text-xs text-text-muted w-8 text-right">
              {Math.round(overlayOpacity * 100)}%
            </span>
          </div>
        </div>
      )}

      {/* Image Zoom & Offset (only when image selected) */}
      {selectedImage && (
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <ZoomIn className="h-3.5 w-3.5 text-text-muted shrink-0" />
            <span className="text-xs text-text-secondary shrink-0 w-12">
              {t('export.compose.zoom', 'Zoom')}
            </span>
            <input
              type="range"
              min={50}
              max={300}
              value={Math.round(imageTransform.zoom * 100)}
              onChange={(e) =>
                onChangeImageTransform({ ...imageTransform, zoom: Number(e.target.value) / 100 })
              }
              disabled={disabled}
              className="flex-1 min-w-0 accent-violet-500"
            />
            <span className="text-xs text-text-muted w-10 text-right font-mono">
              {Math.round(imageTransform.zoom * 100)}%
            </span>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <Move className="h-3.5 w-3.5 text-text-muted shrink-0" />
            <span className="text-[10px] text-text-muted">X</span>
            <input
              type="range"
              min={-500}
              max={500}
              value={imageTransform.offsetX}
              onChange={(e) => onChangeImageTransform({ ...imageTransform, offsetX: Number(e.target.value) })}
              disabled={disabled}
              className="flex-1 min-w-0 accent-violet-500"
            />
            <span className="text-[10px] text-text-muted w-10 text-right font-mono">{imageTransform.offsetX}</span>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-3.5" />
            <span className="text-[10px] text-text-muted">Y</span>
            <input
              type="range"
              min={-500}
              max={500}
              value={imageTransform.offsetY}
              onChange={(e) => onChangeImageTransform({ ...imageTransform, offsetY: Number(e.target.value) })}
              disabled={disabled}
              className="flex-1 min-w-0 accent-violet-500"
            />
            <span className="text-[10px] text-text-muted w-10 text-right font-mono">{imageTransform.offsetY}</span>
          </div>
          {(imageTransform.zoom !== 1 || imageTransform.offsetX !== 0 || imageTransform.offsetY !== 0) && (
            <button
              onClick={() => onChangeImageTransform(DEFAULT_IMAGE_TRANSFORM)}
              className="text-[10px] text-violet-400 hover:text-violet-300 transition-colors"
              disabled={disabled}
            >
              {t('export.compose.resetImage', 'Reset Image Position')}
            </button>
          )}
        </div>
      )}

      {/* Create button — hidden when parent moves it to the modal footer */}
      {!hideComposeButton && (
        <div className="flex justify-end">
          <Button
            variant="cta"
            size="sm"
            onClick={onSubmitCompose}
            disabled={disabled || !selectedImage || composeDisabled}
          >
            <ImageIcon className="h-4 w-4 mr-2" />
            {t('export.compose.create', 'Create Thumbnail')}
          </Button>
        </div>
      )}
    </div>
  );
}
