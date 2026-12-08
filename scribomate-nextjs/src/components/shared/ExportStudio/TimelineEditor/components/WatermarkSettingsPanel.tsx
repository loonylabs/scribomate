'use client';

/**
 * WatermarkSettingsPanel Component
 *
 * Settings panel for global watermark configuration.
 * Supports two modes: Text (using shared TextStyleControls) and Logo (image upload).
 *
 * Features:
 * - Enable/disable toggle
 * - Mode radio: Text / Logo
 * - Start/End offset sliders (timing)
 * - Position presets (4 corners) + fine-tune X/Y offsets
 * - Text mode: text input + shared TextStyleControls + opacity + scale
 * - Logo mode: image upload (base64) + scale + opacity
 * - Live preview
 *
 * @since Watermark Feature
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X, Shield, ImageIcon, Type, Clock, MapPin, Eye, Maximize, Upload, Trash2,
} from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { TextStyleControls, SectionHeader } from './TextStyleControls';
import type { WatermarkConfig, WatermarkPosition, WatermarkTextSettings } from '@/remotion/types';
import type { TextStyleSettings } from '../TimelineEditor.types';

// ============================================================================
// Constants
// ============================================================================

export const DEFAULT_WATERMARK_CONFIG: WatermarkConfig = {
  enabled: false,
  mode: 'text',
  startOffsetSeconds: 0,
  endOffsetSeconds: 0,
  position: 'bottom-right',
  offsetX: 0,
  offsetY: 0,
  textSettings: {
    text: '',
    fontFamily: 'Inter',
    fontSize: 24,
    fontWeight: 'normal',
    fontStyle: 'normal',
    textAlign: 'left',
    lineHeight: 1.2,
    letterSpacing: 0,
    textColor: '#ffffff',
    backgroundColor: '#000000',
    backgroundEnabled: false,
    backgroundPadding: 8,
    backgroundBorderRadius: 4,
    textShadowEnabled: true,
    textShadowColor: '#000000',
    textShadowBlur: 4,
    textShadowOffsetX: 0,
    textShadowOffsetY: 2,
    opacity: 0.7,
    scale: 1.0,
  },
  logoSettings: {
    dataUrl: '',
    scale: 1.0,
    opacity: 0.5,
  },
};

const POSITION_OPTIONS: Array<{ value: WatermarkPosition; label: string; short: string }> = [
  { value: 'top-left', label: 'Top Left', short: 'TL' },
  { value: 'top-right', label: 'Top Right', short: 'TR' },
  { value: 'bottom-left', label: 'Bottom Left', short: 'BL' },
  { value: 'bottom-right', label: 'Bottom Right', short: 'BR' },
];

const POSITION_PRESETS: Record<WatermarkPosition, { x: number; y: number }> = {
  'top-left':     { x: 0.08, y: 0.08 },
  'top-right':    { x: 0.92, y: 0.08 },
  'bottom-left':  { x: 0.08, y: 0.92 },
  'bottom-right': { x: 0.92, y: 0.92 },
};

// ============================================================================
// Component
// ============================================================================

interface WatermarkSettingsPanelProps {
  config: WatermarkConfig;
  onUpdate: (config: WatermarkConfig) => void;
  onClose: () => void;
}

export function WatermarkSettingsPanel({ config, onUpdate, onClose }: WatermarkSettingsPanelProps) {
  const [local, setLocal] = useState<WatermarkConfig>(config);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync local state when external config changes
  useEffect(() => {
    setLocal(config);
  }, [config]);

  // Push full config updates to parent
  const update = useCallback(
    (updates: Partial<WatermarkConfig>) => {
      const newConfig = { ...local, ...updates };
      setLocal(newConfig);
      onUpdate(newConfig);
    },
    [local, onUpdate]
  );

  // Update text settings (nested merge)
  const updateTextSettings = useCallback(
    (updates: Partial<WatermarkTextSettings>) => {
      const newTextSettings = { ...local.textSettings, ...updates };
      update({ textSettings: newTextSettings });
    },
    [local.textSettings, update]
  );

  // Bridge for TextStyleControls (accepts Partial<TextStyleSettings>)
  const handleTextStyleUpdate = useCallback(
    (updates: Partial<TextStyleSettings>) => {
      updateTextSettings(updates as Partial<WatermarkTextSettings>);
    },
    [updateTextSettings]
  );

  // Logo file upload handler
  const handleLogoUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) return;
      if (file.size > 2 * 1024 * 1024) {
        alert('Logo file must be under 2MB');
        return;
      }

      const reader = new FileReader();
      reader.onload = (evt) => {
        const dataUrl = evt.target?.result as string;
        update({
          logoSettings: { ...local.logoSettings, dataUrl },
        });
      };
      reader.readAsDataURL(file);
    },
    [local.logoSettings, update]
  );

  const handleRemoveLogo = useCallback(() => {
    update({
      logoSettings: { ...local.logoSettings, dataUrl: '' },
    });
  }, [local.logoSettings, update]);

  // Preview position calculation
  const previewPos = {
    x: Math.max(0, Math.min(1, POSITION_PRESETS[local.position].x + local.offsetX)),
    y: Math.max(0, Math.min(1, POSITION_PRESETS[local.position].y + local.offsetY)),
  };

  return (
    <div data-testid="watermark-settings-panel" className="bg-panel w-80 h-full">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-border bg-panel">
        <div className="flex items-center gap-2">
          <Shield size={18} className="text-amber-400" />
          <h3 className="text-text-primary font-medium">Watermark</h3>
        </div>
        <IconButton onClick={onClose} size="sm" styleMode="outline" aria-label="Close watermark settings">
          <X size={14} />
        </IconButton>
      </div>

      <div className="p-4 space-y-5 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 60px)' }}>

        {/* ================================================================
            ENABLE TOGGLE
            ================================================================ */}
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={local.enabled}
              onChange={(e) => update({ enabled: e.target.checked })}
              className="rounded accent-amber-500"
            />
            <span className="text-text-primary text-sm font-medium">Enable Watermark</span>
          </label>
        </div>

        {local.enabled && (
          <>
            {/* ================================================================
                MODE RADIO
                ================================================================ */}
            <div>
              <SectionHeader icon={<Shield size={14} />} label="Mode" />
              <div className="flex gap-2">
                {(['text', 'logo'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => update({ mode })}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm transition-colors ${
                      local.mode === mode
                        ? 'bg-amber-500 text-white'
                        : 'bg-surface text-text-primary hover:bg-highlight-hover'
                    }`}
                  >
                    {mode === 'text' ? <Type size={14} /> : <ImageIcon size={14} />}
                    {mode === 'text' ? 'Text' : 'Logo'}
                  </button>
                ))}
              </div>
            </div>

            {/* ================================================================
                TIMING (Start/End Offsets)
                ================================================================ */}
            <div>
              <SectionHeader icon={<Clock size={14} />} label="Timing" />

              <div className="flex items-center gap-3 mb-2">
                <span className="text-text-muted text-xs w-16">Start Delay</span>
                <input
                  type="range"
                  min={0}
                  max={120}
                  step={1}
                  value={local.startOffsetSeconds}
                  onChange={(e) => update({ startOffsetSeconds: parseInt(e.target.value) })}
                  className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                />
                <span className="text-text-muted text-xs w-10 text-right">{local.startOffsetSeconds}s</span>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-text-muted text-xs w-16">End Offset</span>
                <input
                  type="range"
                  min={0}
                  max={120}
                  step={1}
                  value={local.endOffsetSeconds}
                  onChange={(e) => update({ endOffsetSeconds: parseInt(e.target.value) })}
                  className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                />
                <span className="text-text-muted text-xs w-10 text-right">{local.endOffsetSeconds}s</span>
              </div>
            </div>

            {/* ================================================================
                POSITION PRESET + FINE-TUNE
                ================================================================ */}
            <div>
              <SectionHeader icon={<MapPin size={14} />} label="Position" />

              {/* 2x2 grid for corner presets */}
              <div className="grid grid-cols-2 gap-2 mb-3">
                {POSITION_OPTIONS.map((opt) => (
                  <RichTooltip key={opt.value} content={opt.label} size="compact">
                    <button
                      onClick={() => update({ position: opt.value })}
                      className={`px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                        local.position === opt.value
                          ? 'bg-amber-500 text-white'
                          : 'bg-surface text-text-primary hover:bg-highlight-hover'
                      }`}
                    >
                      {opt.short}
                    </button>
                  </RichTooltip>
                ))}
              </div>

              {/* Fine-tune offsets */}
              <div className="flex items-center gap-3 mb-1">
                <span className="text-text-muted text-xs w-14">Offset X</span>
                <input
                  type="range"
                  min={-0.15}
                  max={0.15}
                  step={0.01}
                  value={local.offsetX}
                  onChange={(e) => update({ offsetX: parseFloat(e.target.value) })}
                  className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                />
                <span className="text-text-muted text-xs w-10 text-right">{(local.offsetX * 100).toFixed(0)}%</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-text-muted text-xs w-14">Offset Y</span>
                <input
                  type="range"
                  min={-0.15}
                  max={0.15}
                  step={0.01}
                  value={local.offsetY}
                  onChange={(e) => update({ offsetY: parseFloat(e.target.value) })}
                  className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                />
                <span className="text-text-muted text-xs w-10 text-right">{(local.offsetY * 100).toFixed(0)}%</span>
              </div>
            </div>

            {/* ================================================================
                TEXT MODE SETTINGS
                ================================================================ */}
            {local.mode === 'text' && (
              <>
                {/* Text Input */}
                <div>
                  <SectionHeader icon={<Type size={14} />} label="Watermark Text" />
                  <input
                    type="text"
                    value={local.textSettings.text}
                    onChange={(e) => updateTextSettings({ text: e.target.value })}
                    className="w-full px-3 py-2 rounded-md border border-border bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    placeholder="e.g. © MyCompany"
                  />
                </div>

                {/* Shared Text Style Controls */}
                <TextStyleControls
                  settings={local.textSettings}
                  onUpdate={handleTextStyleUpdate}
                />

                {/* Opacity + Scale for text watermark */}
                <div>
                  <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
                    <Eye size={14} />
                    Opacity
                  </label>
                  <div className="flex items-center gap-3 mb-3">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={local.textSettings.opacity}
                      onChange={(e) => updateTextSettings({ opacity: parseFloat(e.target.value) })}
                      className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                    />
                    <span className="text-text-muted text-xs w-10 text-right">{Math.round(local.textSettings.opacity * 100)}%</span>
                  </div>

                  <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
                    <Maximize size={14} />
                    Scale
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0.3}
                      max={3}
                      step={0.1}
                      value={local.textSettings.scale}
                      onChange={(e) => updateTextSettings({ scale: parseFloat(e.target.value) })}
                      className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                    />
                    <span className="text-text-muted text-xs w-10 text-right">{local.textSettings.scale.toFixed(1)}x</span>
                  </div>
                </div>
              </>
            )}

            {/* ================================================================
                LOGO MODE SETTINGS
                ================================================================ */}
            {local.mode === 'logo' && (
              <>
                {/* Upload */}
                <div>
                  <SectionHeader icon={<ImageIcon size={14} />} label="Logo Image" />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml,image/webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />

                  {local.logoSettings.dataUrl ? (
                    <div className="space-y-2">
                      <div className="relative w-full rounded-md overflow-hidden border border-border bg-surface p-3 flex items-center justify-center">
                        <img
                          // eslint-disable-next-line no-restricted-syntax -- dataUrl is a base64 data: URI from a user file upload, not a remote ref.
                          src={local.logoSettings.dataUrl}
                          alt="Watermark logo"
                          className="max-h-20 max-w-full object-contain"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-surface text-text-primary text-xs hover:bg-highlight-hover transition-colors"
                        >
                          <Upload size={12} />
                          Replace
                        </button>
                        <button
                          onClick={handleRemoveLogo}
                          className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-surface text-red-400 text-xs hover:bg-red-500/10 transition-colors"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full flex flex-col items-center justify-center gap-2 px-4 py-6 rounded-md border-2 border-dashed border-border bg-surface text-text-muted hover:border-amber-500 hover:text-amber-400 transition-colors cursor-pointer"
                    >
                      <Upload size={20} />
                      <span className="text-xs">Click to upload logo (PNG, JPG, SVG, max 2MB)</span>
                    </button>
                  )}
                </div>

                {/* Scale + Opacity for logo */}
                <div>
                  <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
                    <Maximize size={14} />
                    Scale
                  </label>
                  <div className="flex items-center gap-3 mb-3">
                    <input
                      type="range"
                      min={0.1}
                      max={3}
                      step={0.1}
                      value={local.logoSettings.scale}
                      onChange={(e) => update({ logoSettings: { ...local.logoSettings, scale: parseFloat(e.target.value) } })}
                      className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                    />
                    <span className="text-text-muted text-xs w-10 text-right">{local.logoSettings.scale.toFixed(1)}x</span>
                  </div>

                  <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
                    <Eye size={14} />
                    Opacity
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={local.logoSettings.opacity}
                      onChange={(e) => update({ logoSettings: { ...local.logoSettings, opacity: parseFloat(e.target.value) } })}
                      className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                    />
                    <span className="text-text-muted text-xs w-10 text-right">{Math.round(local.logoSettings.opacity * 100)}%</span>
                  </div>
                </div>
              </>
            )}

            {/* ================================================================
                LIVE PREVIEW
                ================================================================ */}
            <div>
              <label className="text-text-secondary text-sm font-medium mb-2 block">Preview</label>
              <div
                className="relative w-full rounded-md overflow-hidden border border-border"
                style={{ aspectRatio: '16/9', backgroundColor: '#1a1a1a' }}
              >
                {/* Placeholder scene content */}
                <div className="absolute inset-0 flex items-center justify-center text-text-muted text-xs opacity-30">
                  Video Content
                </div>

                {/* Watermark preview */}
                {local.mode === 'text' && local.textSettings.text && (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${previewPos.x * 100}%`,
                      top: `${previewPos.y * 100}%`,
                      transform: `translate(-50%, -50%) scale(${Math.min(local.textSettings.scale, 1.5)})`,
                      opacity: local.textSettings.opacity,
                      fontFamily: local.textSettings.fontFamily,
                      fontSize: `${Math.min(local.textSettings.fontSize * 0.25, 16)}px`,
                      fontWeight: local.textSettings.fontWeight,
                      fontStyle: local.textSettings.fontStyle,
                      color: local.textSettings.textColor,
                      backgroundColor: local.textSettings.backgroundEnabled
                        ? local.textSettings.backgroundColor + 'B3'
                        : 'transparent',
                      padding: local.textSettings.backgroundEnabled
                        ? `${local.textSettings.backgroundPadding * 0.25}px`
                        : undefined,
                      borderRadius: local.textSettings.backgroundEnabled
                        ? `${local.textSettings.backgroundBorderRadius * 0.25}px`
                        : undefined,
                      textShadow: local.textSettings.textShadowEnabled
                        ? `${local.textSettings.textShadowOffsetX}px ${local.textSettings.textShadowOffsetY}px ${local.textSettings.textShadowBlur}px ${local.textSettings.textShadowColor}`
                        : 'none',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {local.textSettings.text}
                  </div>
                )}

                {local.mode === 'logo' && local.logoSettings.dataUrl && (
                  <img
                    // eslint-disable-next-line no-restricted-syntax -- dataUrl is a base64 data: URI, not a remote ref.
                    src={local.logoSettings.dataUrl}
                    alt="Logo preview"
                    style={{
                      position: 'absolute',
                      left: `${previewPos.x * 100}%`,
                      top: `${previewPos.y * 100}%`,
                      transform: `translate(-50%, -50%) scale(${Math.min(local.logoSettings.scale * 0.5, 1)})`,
                      opacity: local.logoSettings.opacity,
                      maxWidth: '25%',
                      maxHeight: '20%',
                      objectFit: 'contain',
                    }}
                  />
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
