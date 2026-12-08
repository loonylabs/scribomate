'use client';

/**
 * TextStyleControls Component
 *
 * Reusable text styling controls extracted from TextOverlayClipEditor.
 * Used by both TextOverlayClipEditor and WatermarkSettingsPanel.
 *
 * Renders: Font, Colors, Background, Text Shadow sections.
 * Does NOT render: text input, position, scale, opacity, animation, preview.
 */

import React from 'react';
import {
  Type, Palette, Square, Sparkles,
  Bold, Italic, AlignLeft, AlignCenter, AlignRight,
} from 'lucide-react';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { TEXT_OVERLAY_FONTS } from '../TimelineEditor.types';
import type { TextStyleSettings } from '../TimelineEditor.types';

// ============================================================================
// Section Header (shared helper, exported for reuse)
// ============================================================================

export function SectionHeader({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
      {icon}
      {label}
    </label>
  );
}

// ============================================================================
// Component
// ============================================================================

interface TextStyleControlsProps {
  settings: TextStyleSettings;
  onUpdate: (updates: Partial<TextStyleSettings>) => void;
}

export function TextStyleControls({ settings, onUpdate }: TextStyleControlsProps) {
  return (
    <>
      {/* ================================================================
          FONT SETTINGS
          ================================================================ */}
      <div>
        <SectionHeader icon={<Type size={14} />} label="Font" />

        {/* Font Family */}
        <select
          value={settings.fontFamily}
          onChange={(e) => onUpdate({ fontFamily: e.target.value })}
          className="w-full px-3 py-1.5 rounded-md border border-border bg-surface text-text-primary text-sm mb-2 focus:outline-none focus:ring-2 focus:ring-cyan-500"
        >
          {TEXT_OVERLAY_FONTS.map((font) => (
            <option key={font.value} value={font.value}>
              {font.label} ({font.category})
            </option>
          ))}
        </select>

        {/* Font Size */}
        <div className="flex items-center gap-3 mb-2">
          <span className="text-text-muted text-xs w-10">Size</span>
          <input
            type="range"
            min={16}
            max={120}
            step={1}
            value={settings.fontSize}
            onChange={(e) => onUpdate({ fontSize: parseInt(e.target.value) })}
            className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
          />
          <span className="text-text-muted text-xs w-10 text-right">{settings.fontSize}px</span>
        </div>

        {/* Bold + Italic + Align */}
        <div className="flex items-center gap-1">
          <RichTooltip content="Bold" size="compact">
            <button
              onClick={() => onUpdate({ fontWeight: settings.fontWeight === 'bold' ? 'normal' : 'bold' })}
              className={`p-1.5 rounded-md transition-colors ${
                settings.fontWeight === 'bold' ? 'bg-cyan-500 text-white' : 'bg-surface text-text-primary hover:bg-highlight-hover'
              }`}
            >
              <Bold size={14} />
            </button>
          </RichTooltip>
          <RichTooltip content="Italic" size="compact">
            <button
              onClick={() => onUpdate({ fontStyle: settings.fontStyle === 'italic' ? 'normal' : 'italic' })}
              className={`p-1.5 rounded-md transition-colors ${
                settings.fontStyle === 'italic' ? 'bg-cyan-500 text-white' : 'bg-surface text-text-primary hover:bg-highlight-hover'
              }`}
            >
              <Italic size={14} />
            </button>
          </RichTooltip>
          <div className="w-px h-5 bg-border mx-1" />
          {(['left', 'center', 'right'] as const).map((align) => {
            const Icon = align === 'left' ? AlignLeft : align === 'center' ? AlignCenter : AlignRight;
            return (
              <RichTooltip key={align} content={`Align ${align}`} size="compact">
                <button
                  onClick={() => onUpdate({ textAlign: align })}
                  className={`p-1.5 rounded-md transition-colors ${
                    settings.textAlign === align ? 'bg-cyan-500 text-white' : 'bg-surface text-text-primary hover:bg-highlight-hover'
                  }`}
                >
                  <Icon size={14} />
                </button>
              </RichTooltip>
            );
          })}
        </div>

        {/* Line Height */}
        <div className="flex items-center gap-3 mt-2">
          <span className="text-text-muted text-xs w-10">Line H</span>
          <input
            type="range"
            min={1.0}
            max={2.5}
            step={0.1}
            value={settings.lineHeight}
            onChange={(e) => onUpdate({ lineHeight: parseFloat(e.target.value) })}
            className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
          />
          <span className="text-text-muted text-xs w-10 text-right">{settings.lineHeight.toFixed(1)}</span>
        </div>

        {/* Letter Spacing */}
        <div className="flex items-center gap-3 mt-1">
          <span className="text-text-muted text-xs w-10">Spacing</span>
          <input
            type="range"
            min={-2}
            max={10}
            step={0.5}
            value={settings.letterSpacing}
            onChange={(e) => onUpdate({ letterSpacing: parseFloat(e.target.value) })}
            className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
          />
          <span className="text-text-muted text-xs w-10 text-right">{settings.letterSpacing}px</span>
        </div>
      </div>

      {/* ================================================================
          COLORS
          ================================================================ */}
      <div>
        <SectionHeader icon={<Palette size={14} />} label="Colors" />
        <div className="flex items-center gap-3 mb-2">
          <span className="text-text-muted text-xs w-14">Text</span>
          <input
            type="color"
            value={settings.textColor}
            onChange={(e) => onUpdate({ textColor: e.target.value })}
            className="w-8 h-8 rounded cursor-pointer border border-border"
          />
          <span className="text-text-muted text-xs flex-1">{settings.textColor}</span>
        </div>
      </div>

      {/* ================================================================
          BACKGROUND
          ================================================================ */}
      <div>
        <SectionHeader icon={<Square size={14} />} label="Background" />
        <div className="flex items-center gap-3 mb-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.backgroundEnabled}
              onChange={(e) => onUpdate({ backgroundEnabled: e.target.checked })}
              className="rounded accent-cyan-500"
            />
            <span className="text-text-primary text-xs">Enabled</span>
          </label>
        </div>

        {settings.backgroundEnabled && (
          <>
            <div className="flex items-center gap-3 mb-2">
              <span className="text-text-muted text-xs w-14">Color</span>
              <input
                type="color"
                value={settings.backgroundColor}
                onChange={(e) => onUpdate({ backgroundColor: e.target.value })}
                className="w-8 h-8 rounded cursor-pointer border border-border"
              />
              <span className="text-text-muted text-xs flex-1">{settings.backgroundColor}</span>
            </div>
            <div className="flex items-center gap-3 mb-1">
              <span className="text-text-muted text-xs w-14">Padding</span>
              <input
                type="range"
                min={0}
                max={40}
                step={2}
                value={settings.backgroundPadding}
                onChange={(e) => onUpdate({ backgroundPadding: parseInt(e.target.value) })}
                className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
              />
              <span className="text-text-muted text-xs w-10 text-right">{settings.backgroundPadding}px</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-text-muted text-xs w-14">Radius</span>
              <input
                type="range"
                min={0}
                max={30}
                step={2}
                value={settings.backgroundBorderRadius}
                onChange={(e) => onUpdate({ backgroundBorderRadius: parseInt(e.target.value) })}
                className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
              />
              <span className="text-text-muted text-xs w-10 text-right">{settings.backgroundBorderRadius}px</span>
            </div>
          </>
        )}
      </div>

      {/* ================================================================
          TEXT SHADOW
          ================================================================ */}
      <div>
        <SectionHeader icon={<Sparkles size={14} />} label="Text Shadow" />
        <div className="flex items-center gap-3 mb-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.textShadowEnabled}
              onChange={(e) => onUpdate({ textShadowEnabled: e.target.checked })}
              className="rounded accent-cyan-500"
            />
            <span className="text-text-primary text-xs">Enabled</span>
          </label>
        </div>

        {settings.textShadowEnabled && (
          <>
            <div className="flex items-center gap-3 mb-2">
              <span className="text-text-muted text-xs w-14">Color</span>
              <input
                type="color"
                value={settings.textShadowColor}
                onChange={(e) => onUpdate({ textShadowColor: e.target.value })}
                className="w-8 h-8 rounded cursor-pointer border border-border"
              />
            </div>
            <div className="flex items-center gap-3 mb-1">
              <span className="text-text-muted text-xs w-14">Blur</span>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={settings.textShadowBlur}
                onChange={(e) => onUpdate({ textShadowBlur: parseInt(e.target.value) })}
                className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
              />
              <span className="text-text-muted text-xs w-10 text-right">{settings.textShadowBlur}px</span>
            </div>
            <div className="flex items-center gap-3 mb-1">
              <span className="text-text-muted text-xs w-14">Offset X</span>
              <input
                type="range"
                min={-10}
                max={10}
                step={1}
                value={settings.textShadowOffsetX}
                onChange={(e) => onUpdate({ textShadowOffsetX: parseInt(e.target.value) })}
                className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
              />
              <span className="text-text-muted text-xs w-10 text-right">{settings.textShadowOffsetX}px</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-text-muted text-xs w-14">Offset Y</span>
              <input
                type="range"
                min={-10}
                max={10}
                step={1}
                value={settings.textShadowOffsetY}
                onChange={(e) => onUpdate({ textShadowOffsetY: parseInt(e.target.value) })}
                className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
              />
              <span className="text-text-muted text-xs w-10 text-right">{settings.textShadowOffsetY}px</span>
            </div>
          </>
        )}
      </div>
    </>
  );
}
