'use client';

/**
 * TextOverlayCreatorModal Component
 *
 * Quick creation modal for new text overlay clips.
 * User enters text, picks font and basic style, then creates the clip.
 * Follows OverlayPickerModal/SFXPickerModal pattern.
 *
 * @since Text Overlay Feature
 */

import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Type } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { TEXT_OVERLAY_FONTS } from '../TimelineEditor.types';

// ============================================================================
// Types
// ============================================================================

export interface TextOverlayCreatorResult {
  text: string;
  fontFamily: string;
  fontSize: number;
  textColor: string;
  backgroundEnabled: boolean;
  backgroundColor: string;
}

interface TextOverlayCreatorModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (result: TextOverlayCreatorResult) => void;
}

// ============================================================================
// Presets
// ============================================================================

const PRESETS = [
  { label: 'Title (Large)', fontSize: 72, fontFamily: 'Inter', textColor: '#ffffff', backgroundEnabled: true, backgroundColor: '#000000' },
  { label: 'Subtitle', fontSize: 36, fontFamily: 'Lora', textColor: '#ffffff', backgroundEnabled: true, backgroundColor: '#000000' },
  { label: 'Caption', fontSize: 24, fontFamily: 'Inter', textColor: '#ffffff', backgroundEnabled: false, backgroundColor: '#000000' },
  { label: 'Chapter Title', fontSize: 56, fontFamily: 'Playfair Display', textColor: '#ffffff', backgroundEnabled: true, backgroundColor: '#1a1a2e' },
  { label: 'Modern', fontSize: 48, fontFamily: 'Montserrat', textColor: '#00d4ff', backgroundEnabled: false, backgroundColor: '#000000' },
  { label: 'Elegant', fontSize: 42, fontFamily: 'Merriweather', textColor: '#ffd700', backgroundEnabled: true, backgroundColor: '#1a0a2e' },
];

// ============================================================================
// Component
// ============================================================================

export function TextOverlayCreatorModal({
  visible,
  onClose,
  onSelect,
}: TextOverlayCreatorModalProps) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [fontFamily, setFontFamily] = useState('Inter');
  const [fontSize, setFontSize] = useState(48);
  const [textColor, setTextColor] = useState('#ffffff');
  const [backgroundEnabled, setBackgroundEnabled] = useState(true);
  const [backgroundColor, setBackgroundColor] = useState('#000000');

  // Reset state when modal opens
  useEffect(() => {
    if (visible) {
      setText('');
      setFontFamily('Inter');
      setFontSize(48);
      setTextColor('#ffffff');
      setBackgroundEnabled(true);
      setBackgroundColor('#000000');
    }
  }, [visible]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!visible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  const handleCreate = useCallback(() => {
    if (!text.trim()) return;
    onSelect({ text: text.trim(), fontFamily, fontSize, textColor, backgroundEnabled, backgroundColor });
    onClose();
  }, [text, fontFamily, fontSize, textColor, backgroundEnabled, backgroundColor, onSelect, onClose]);

  const applyPreset = useCallback((preset: typeof PRESETS[number]) => {
    setFontFamily(preset.fontFamily);
    setFontSize(preset.fontSize);
    setTextColor(preset.textColor);
    setBackgroundEnabled(preset.backgroundEnabled);
    setBackgroundColor(preset.backgroundColor);
  }, []);

  if (!visible) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Text Overlay"
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10000] animate-in fade-in duration-200 p-4"
      onClick={onClose}
    >
      <div
        className="bg-panel border border-border rounded-lg shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-2">
            <Type size={20} className="text-cyan-400" />
            <h2 className="text-lg font-semibold text-text-primary">Add Text Overlay</h2>
          </div>
          <RichTooltip content="Close (Esc)" size="compact">
            <button
              onClick={onClose}
              className="p-2 text-text-primary hover:bg-red-600 hover:text-white rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </RichTooltip>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* Text Input */}
          <div>
            <label className="text-sm font-medium text-text-secondary block mb-1">Text</label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 rounded-md border border-border bg-surface text-text-primary text-sm resize-y focus:outline-none focus:ring-2 focus:ring-cyan-500"
              placeholder="Enter your text here..."
              autoFocus
            />
          </div>

          {/* Presets */}
          <div>
            <label className="text-sm font-medium text-text-secondary block mb-2">Quick Presets</label>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => applyPreset(preset)}
                  className="p-2 rounded-md border border-border bg-surface hover:bg-highlight-hover hover:border-cyan-500/50 transition-colors text-left"
                >
                  <div
                    className="text-xs font-medium truncate mb-0.5"
                    style={{ color: preset.textColor, fontFamily: preset.fontFamily }}
                  >
                    {preset.label}
                  </div>
                  <div className="text-[10px] text-text-muted">
                    {preset.fontFamily} · {preset.fontSize}px
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Basic Settings Row */}
          <div className="flex items-end gap-4">
            {/* Font */}
            <div className="flex-1">
              <label className="text-sm font-medium text-text-secondary block mb-1">Font</label>
              <select
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
                className="w-full px-3 py-1.5 rounded-md border border-border bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                {TEXT_OVERLAY_FONTS.map((font) => (
                  <option key={font.value} value={font.value}>{font.label}</option>
                ))}
              </select>
            </div>

            {/* Size */}
            <div className="w-24">
              <label className="text-sm font-medium text-text-secondary block mb-1">Size</label>
              <input
                type="number"
                min={16}
                max={120}
                value={fontSize}
                onChange={(e) => setFontSize(parseInt(e.target.value) || 48)}
                className="w-full px-3 py-1.5 rounded-md border border-border bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            {/* Text Color */}
            <div className="w-20">
              <label className="text-sm font-medium text-text-secondary block mb-1">Color</label>
              <input
                type="color"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
                className="w-full h-[34px] rounded cursor-pointer border border-border"
              />
            </div>

            {/* BG Color */}
            <div className="w-20">
              <label className="text-sm font-medium text-text-secondary block mb-1">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backgroundEnabled}
                    onChange={(e) => setBackgroundEnabled(e.target.checked)}
                    className="rounded accent-cyan-500"
                  />
                  <span className="text-xs">BG</span>
                </label>
              </label>
              <input
                type="color"
                value={backgroundColor}
                onChange={(e) => setBackgroundColor(e.target.value)}
                disabled={!backgroundEnabled}
                className="w-full h-[34px] rounded cursor-pointer border border-border disabled:opacity-40"
              />
            </div>
          </div>

          {/* Preview */}
          <div
            className="relative w-full rounded-md overflow-hidden border border-border"
            style={{ aspectRatio: '16/9', backgroundColor: '#1a1a1a' }}
          >
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                fontFamily,
                fontSize: `${Math.min(fontSize * 0.4, 32)}px`,
                fontWeight: 'bold',
                color: textColor,
                backgroundColor: backgroundEnabled ? backgroundColor + 'B3' : 'transparent',
                padding: backgroundEnabled ? '8px 16px' : undefined,
                borderRadius: backgroundEnabled ? '8px' : undefined,
                textAlign: 'center',
                maxWidth: '90%',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                textShadow: '0 2px 4px rgba(0,0,0,0.5)',
              }}
            >
              {text || 'Preview text...'}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-border flex justify-end gap-2 flex-shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="cta"
            size="sm"
            onClick={handleCreate}
            disabled={!text.trim()}
          >
            Add Text Overlay
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
