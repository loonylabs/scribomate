/**
 * ThumbnailTextControls - Explicit text styling controls for thumbnail generation
 *
 * Controls: position (9-grid), text colors, size, background toggle + color.
 * All values are injected into the LLM prompt for precise TTI text rendering.
 *
 * Layout: PositionGrid on the left, controls on the right.
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { PositionGrid } from './PositionGrid';
import { TEXT_OVERLAY_FONTS } from './TimelineEditor/TimelineEditor.types';
import { TEXT_EFFECT_PRESETS, type TextEffectPresetId } from '@/lib/config/thumbnail';
import type { ThumbnailTextConfig, ThumbnailTextSizePreset } from '@/types/series.types';

interface ThumbnailTextControlsProps {
  /** Current text config */
  config: ThumbnailTextConfig;
  /** Called when any config field changes */
  onChange: (config: ThumbnailTextConfig) => void;
  /** Title text for preview in position grid */
  titlePreview?: string;
  /** Subtitle text for preview in position grid */
  subtitlePreview?: string;
  /** Disabled state (e.g., during generation) */
  disabled?: boolean;
  /** Hide the position grid (e.g., in compose mode where position is preset-driven) */
  hidePositionGrid?: boolean;
  /** Hide the background toggle (e.g., in compose mode where the overlay shape is the background) */
  hideBackground?: boolean;
  /** Show text effect controls (outline, shadow — for compose mode) */
  showEffects?: boolean;
}

/** Preset buttons map to numeric title font sizes (reference pixels at 1280px canvas width) */
const SIZE_PRESETS: Array<{ label: string; value: number }> = [
  { label: 'S', value: 64 },
  { label: 'M', value: 96 },
  { label: 'L', value: 128 },
  { label: 'XL', value: 176 },
  { label: 'XXL', value: 224 },
];

export function ThumbnailTextControls({
  config,
  onChange,
  titlePreview,
  subtitlePreview,
  disabled = false,
  hidePositionGrid = false,
  hideBackground = false,
  showEffects = false,
}: ThumbnailTextControlsProps) {
  const { t } = useTranslation();

  const update = (partial: Partial<ThumbnailTextConfig>) => {
    onChange({ ...config, ...partial });
  };

  const updateBackground = (partial: Partial<ThumbnailTextConfig['background']>) => {
    onChange({ ...config, background: { ...config.background, ...partial } });
  };

  const updateOutline = (partial: Partial<NonNullable<ThumbnailTextConfig['outline']>>) => {
    onChange({ ...config, outline: { ...(config.outline || { enabled: false, color: '#000000', width: 3 }), ...partial } });
  };

  const updateShadow = (partial: Partial<NonNullable<ThumbnailTextConfig['shadow']>>) => {
    onChange({ ...config, shadow: { ...(config.shadow || { enabled: false, color: '#000000', blur: 6, offsetX: 3, offsetY: 3 }), ...partial } });
  };

  const applyEffectPreset = (presetId: TextEffectPresetId) => {
    const preset = TEXT_EFFECT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange({ ...config, outline: { ...preset.outline }, shadow: { ...preset.shadow } });
  };

  /** Detect which effect preset matches current config (for highlighting) */
  const activeEffectPresetId: TextEffectPresetId | null = (() => {
    if (!config.outline?.enabled && !config.shadow?.enabled) return 'none';
    for (const preset of TEXT_EFFECT_PRESETS) {
      if (preset.id === 'none') continue;
      const outlineMatch = (config.outline?.enabled === preset.outline.enabled);
      const shadowMatch = (config.shadow?.enabled === preset.shadow.enabled);
      if (outlineMatch && shadowMatch) return preset.id;
    }
    return null; // custom values — no preset matches
  })();

  return (
    <div className="flex gap-3 min-w-0">
      {/* Left: Position Grid (hidden in compose mode — position is preset-driven) */}
      {!hidePositionGrid && (
      <div className="w-[140px] shrink-0">
        <span className="text-xs text-text-muted mb-1 block">
          {t('export.textPosition', 'Position')}
        </span>
        <PositionGrid
          value={config.position}
          onChange={(position) => update({ position })}
          titlePreview={titlePreview}
          subtitlePreview={subtitlePreview}
          titleColor={config.titleColor}
          subtitleColor={config.subtitleColor}
          size={config.size}
          background={config.background}
          disabled={disabled}
        />
      </div>
      )}

      {/* Right: Color + Size + Font + Background controls */}
      <div className="flex-1 min-w-0 space-y-2.5">
        {/* Title Color */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-muted w-20 shrink-0">
            {t('export.titleColor', 'Title Color')}
          </span>
          <input
            type="color"
            value={config.titleColor}
            onChange={(e) => update({ titleColor: e.target.value })}
            className="w-7 h-7 rounded cursor-pointer border border-border"
            disabled={disabled}
          />
          <span className="text-[10px] text-text-muted font-mono">{config.titleColor}</span>
        </div>

        {/* Subtitle Color */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-muted w-20 shrink-0">
            {t('export.subtitleColor', 'Subtitle Color')}
          </span>
          <input
            type="color"
            value={config.subtitleColor}
            onChange={(e) => update({ subtitleColor: e.target.value })}
            className="w-7 h-7 rounded cursor-pointer border border-border"
            disabled={disabled}
          />
          <span className="text-[10px] text-text-muted font-mono">{config.subtitleColor}</span>
        </div>

        {/* Size — numeric slider + preset buttons */}
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs text-text-muted w-20 shrink-0">
              {t('export.textSize', 'Size')}
            </span>
            <input
              type="range"
              min={32}
              max={300}
              step={2}
              value={config.size}
              onChange={(e) => update({ size: Number(e.target.value) })}
              disabled={disabled}
              className="flex-1 min-w-0 accent-violet-500"
            />
            <input
              type="number"
              min={32}
              max={300}
              step={2}
              value={config.size}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v >= 32 && v <= 300) update({ size: v });
              }}
              disabled={disabled}
              className={cn(
                'w-14 shrink-0 px-1.5 py-0.5 text-xs text-center rounded border border-border bg-panel text-text-primary font-mono',
                disabled && 'opacity-50 cursor-not-allowed'
              )}
            />
            <span className="text-[10px] text-text-muted shrink-0">px</span>
          </div>
          <div className="flex items-center gap-1 flex-wrap ml-[calc(theme(spacing.20)+theme(spacing.2))]">
            {SIZE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                onClick={() => update({ size: preset.value })}
                disabled={disabled}
                className={cn(
                  'px-2 py-0.5 text-[10px] font-medium rounded-full border transition-colors',
                  config.size === preset.value
                    ? 'bg-violet-500/20 border-violet-500/40 text-violet-400'
                    : 'border-border text-text-secondary hover:bg-highlight-hover',
                  disabled && 'opacity-50 cursor-not-allowed'
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Font Family */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-text-muted w-20 shrink-0">
            {t('export.fontFamily', 'Font')}
          </span>
          <select
            value={config.fontFamily || ''}
            onChange={(e) => update({ fontFamily: e.target.value || undefined })}
            disabled={disabled}
            className={cn(
              'flex-1 min-w-0 px-2 py-1 text-xs rounded-md border border-border bg-panel text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500 truncate',
              disabled && 'opacity-50 cursor-not-allowed'
            )}
          >
            <option value="">{t('export.fontDefault', 'Default (sans-serif)')}</option>
            {TEXT_OVERLAY_FONTS.map((font) => (
              <option key={font.value} value={font.value} style={{ fontFamily: font.value }}>
                {font.label}
              </option>
            ))}
          </select>
        </div>

        {/* Text Alignment (compose mode only) */}
        {showEffects && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-muted w-20 shrink-0">
            {t('export.textAlign', 'Align')}
          </span>
          <div className="flex rounded-md border border-border overflow-hidden">
            {(['left', 'center', 'right'] as const).map((align) => (
              <button
                key={align}
                onClick={() => update({ textAlign: config.textAlign === align ? undefined : align })}
                disabled={disabled}
                className={cn(
                  'px-3 py-1 text-xs font-medium transition-colors',
                  config.textAlign === align
                    ? 'bg-violet-500 text-white'
                    : 'text-text-secondary hover:bg-highlight-hover',
                  disabled && 'opacity-50 cursor-not-allowed'
                )}
              >
                {align === 'left' ? '←' : align === 'right' ? '→' : '↔'}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-text-muted">
            {config.textAlign
              ? t(`export.align.${config.textAlign}`, config.textAlign)
              : t('export.align.auto', 'auto')}
          </span>
        </div>
        )}

        {/* Text Position Offset (compose mode only) */}
        {showEffects && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-muted w-20 shrink-0">
            {t('export.textOffset', 'Offset')}
          </span>
          <span className="text-[10px] text-text-muted">X</span>
          <input
            type="range"
            min={-200}
            max={200}
            value={config.offset?.x ?? 0}
            onChange={(e) => update({ offset: { x: Number(e.target.value), y: config.offset?.y ?? 0 } })}
            disabled={disabled}
            className="w-20 accent-violet-500"
          />
          <span className="text-[10px] text-text-muted w-8">{config.offset?.x ?? 0}</span>
          <span className="text-[10px] text-text-muted">Y</span>
          <input
            type="range"
            min={-200}
            max={200}
            value={config.offset?.y ?? 0}
            onChange={(e) => update({ offset: { x: config.offset?.x ?? 0, y: Number(e.target.value) } })}
            disabled={disabled}
            className="w-20 accent-violet-500"
          />
          <span className="text-[10px] text-text-muted w-8">{config.offset?.y ?? 0}</span>
        </div>
        )}

        {/* Background (hidden in compose mode — overlay shape is the background) */}
        {!hideBackground && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-muted w-20 shrink-0">
            {t('export.textBg', 'Background')}
          </span>
          <button
            onClick={() => updateBackground({ enabled: !config.background.enabled })}
            disabled={disabled}
            className={cn(
              'px-2.5 py-1 text-xs rounded-md border transition-colors',
              config.background.enabled
                ? 'bg-violet-500/20 border-violet-500/40 text-violet-400'
                : 'border-border text-text-muted hover:bg-highlight-hover',
              disabled && 'opacity-50 cursor-not-allowed'
            )}
          >
            {config.background.enabled ? 'On' : 'Off'}
          </button>
          {config.background.enabled && (
            <>
              <input
                type="color"
                value={config.background.color}
                onChange={(e) => updateBackground({ color: e.target.value })}
                className="w-7 h-7 rounded cursor-pointer border border-border"
                disabled={disabled}
              />
              <span className="text-[10px] text-text-muted font-mono">{config.background.color}</span>
            </>
          )}
        </div>
        )}

        {/* Text Effects (compose mode only) */}
        {showEffects && (
        <>
        {/* Effect Presets */}
        <div className="space-y-1.5">
          <span className="text-xs text-text-muted">
            {t('export.textEffect', 'Effect')}
          </span>
          <div className="flex flex-wrap gap-1">
            {TEXT_EFFECT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                onClick={() => applyEffectPreset(preset.id)}
                disabled={disabled}
                className={cn(
                  'px-2 py-0.5 text-[10px] rounded-full border transition-colors',
                  activeEffectPresetId === preset.id
                    ? 'bg-violet-500/20 border-violet-500/40 text-violet-400 font-medium'
                    : 'border-border text-text-secondary hover:bg-highlight-hover',
                )}
                title={preset.descriptionEn}
              >
                {t(`export.effect.${preset.id}`, preset.labelEn)}
              </button>
            ))}
          </div>
        </div>

        {/* Outline controls */}
        {config.outline?.enabled && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-muted w-20 shrink-0">
            {t('export.outline', 'Outline')}
          </span>
          <input
            type="color"
            value={config.outline.color}
            onChange={(e) => updateOutline({ color: e.target.value })}
            className="w-6 h-6 rounded cursor-pointer border border-border"
            disabled={disabled}
          />
          <input
            type="range"
            min={1}
            max={8}
            value={config.outline.width}
            onChange={(e) => updateOutline({ width: Number(e.target.value) })}
            disabled={disabled}
            className="w-20 accent-violet-500"
          />
          <span className="text-[10px] text-text-muted w-6">{config.outline.width}px</span>
        </div>
        )}

        {/* Shadow controls */}
        {config.shadow?.enabled && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-muted w-20 shrink-0">
              {t('export.shadow', 'Shadow')}
            </span>
            <input
              type="color"
              value={config.shadow.color}
              onChange={(e) => updateShadow({ color: e.target.value })}
              className="w-6 h-6 rounded cursor-pointer border border-border"
              disabled={disabled}
            />
            <span className="text-[10px] text-text-muted shrink-0">Blur</span>
            <input
              type="range"
              min={0}
              max={20}
              value={config.shadow.blur}
              onChange={(e) => updateShadow({ blur: Number(e.target.value) })}
              disabled={disabled}
              className="w-16 accent-violet-500"
            />
            <span className="text-[10px] text-text-muted w-6">{config.shadow.blur}</span>
          </div>
          <div className="flex items-center gap-2 ml-[calc(theme(spacing.20)+theme(spacing.2))]">
            <span className="text-[10px] text-text-muted shrink-0">X</span>
            <input
              type="range"
              min={-10}
              max={10}
              value={config.shadow.offsetX}
              onChange={(e) => updateShadow({ offsetX: Number(e.target.value) })}
              disabled={disabled}
              className="w-16 accent-violet-500"
            />
            <span className="text-[10px] text-text-muted w-6">{config.shadow.offsetX}</span>
            <span className="text-[10px] text-text-muted shrink-0">Y</span>
            <input
              type="range"
              min={-10}
              max={10}
              value={config.shadow.offsetY}
              onChange={(e) => updateShadow({ offsetY: Number(e.target.value) })}
              disabled={disabled}
              className="w-16 accent-violet-500"
            />
            <span className="text-[10px] text-text-muted w-6">{config.shadow.offsetY}</span>
          </div>
        </div>
        )}
        </>
        )}
      </div>
    </div>
  );
}
