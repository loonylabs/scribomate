'use client';

/**
 * KaraokeSubtitlesPanel Component
 *
 * Settings panel for karaoke-style word-by-word subtitles.
 * Follows the WatermarkSettingsPanel pattern.
 *
 * Features:
 * - Generate timestamps button (triggers Whisper STT processing)
 * - Enable/disable toggle (only after timestamps are generated)
 * - Highlight color picker (active word color)
 * - Text style controls (font, color, shadow, background)
 * - Opacity, position Y, and scale sliders
 *
 * @since Karaoke Subtitles Feature v1.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { X, MessageSquareText, Loader2, CheckCircle, AlertCircle, Sparkles } from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { Button } from '@/components/design-system/Button';
import { TextStyleControls, SectionHeader } from './TextStyleControls';
import type { KaraokeConfig } from '@/remotion/types';
import type { TextStyleSettings } from '../TimelineEditor.types';
import type { KaraokeTimestampStatus, SectionTimestampInput } from '@/lib/hooks/exports/useKaraokeTimestamps';

// ============================================================================
// Constants
// ============================================================================

export const DEFAULT_KARAOKE_CONFIG: KaraokeConfig = {
  enabled: false,
  highlightColor: '#FFFF00',
  textColor: '#FFFFFF',
  fontFamily: 'Inter',
  fontSize: 36,
  fontWeight: 'bold',
  fontStyle: 'normal',
  textAlign: 'center',
  lineHeight: 1.4,
  letterSpacing: 0,
  backgroundColor: '#000000',
  backgroundEnabled: true,
  backgroundPadding: 12,
  backgroundBorderRadius: 8,
  textShadowEnabled: true,
  textShadowColor: '#000000',
  textShadowBlur: 6,
  textShadowOffsetX: 0,
  textShadowOffsetY: 2,
  opacity: 0.95,
  positionY: 0.85,
  scale: 1.0,
  // sectionTimestamps omitted — injected at runtime from cnt_book_sections (KAR02)
};

// ============================================================================
// Component
// ============================================================================

interface KaraokeSubtitlesPanelProps {
  config: KaraokeConfig;
  onUpdate: (config: KaraokeConfig) => void;
  onClose: () => void;
  bookId: string;
  chapters: Array<{ id: string; audioMediaRef?: import('@/lib/storage/mediaRef.types').MediaRef | null; hasAudio: boolean; sectionText?: string }>;
  timestampStatus: KaraokeTimestampStatus;
  totalWords: number;
  onGenerateTimestamps: (sections: SectionTimestampInput[]) => void;
  onResetTimestamps: () => void;
  /** Currently active locale in Timeline Editor (TR04) */
  activeLocale?: string;
  /** Native locale of the book (TR04) */
  nativeLocale?: string;
}

export function KaraokeSubtitlesPanel({
  config,
  onUpdate,
  onClose,
  chapters,
  timestampStatus,
  totalWords,
  onGenerateTimestamps,
  onResetTimestamps,
  activeLocale,
  nativeLocale,
}: KaraokeSubtitlesPanelProps) {
  const [local, setLocal] = useState<KaraokeConfig>(config);

  // Sync local state when external config changes
  useEffect(() => {
    setLocal(config);
  }, [config]);

  // Push full config updates to parent
  const update = useCallback(
    (updates: Partial<KaraokeConfig>) => {
      const newConfig = { ...local, ...updates };
      setLocal(newConfig);
      onUpdate(newConfig);
    },
    [local, onUpdate]
  );

  // Map KaraokeConfig text fields to TextStyleSettings for the shared control
  const textStyleSettings: TextStyleSettings = {
    fontFamily: local.fontFamily,
    fontSize: local.fontSize,
    fontWeight: local.fontWeight,
    fontStyle: local.fontStyle,
    textAlign: local.textAlign,
    lineHeight: local.lineHeight,
    letterSpacing: local.letterSpacing,
    textColor: local.textColor,
    backgroundColor: local.backgroundColor,
    backgroundEnabled: local.backgroundEnabled,
    backgroundPadding: local.backgroundPadding,
    backgroundBorderRadius: local.backgroundBorderRadius,
    textShadowEnabled: local.textShadowEnabled,
    textShadowColor: local.textShadowColor,
    textShadowBlur: local.textShadowBlur,
    textShadowOffsetX: local.textShadowOffsetX,
    textShadowOffsetY: local.textShadowOffsetY,
  };

  const handleTextStyleUpdate = useCallback((updates: Partial<TextStyleSettings>) => {
    update(updates);
  }, [update]);

  // Sections with audio for generation
  const sectionsWithAudio = chapters.filter(ch => ch.hasAudio && ch.audioMediaRef);
  // Timestamps are in cnt_book_sections — use hook status + word count as signals (KAR02)
  const hasTimestamps = timestampStatus === 'completed' && totalWords > 0;
  const isGenerating = timestampStatus === 'pending' || timestampStatus === 'processing';

  const handleGenerate = () => {
    const sections: SectionTimestampInput[] = sectionsWithAudio.map(ch => ({
      sectionId: ch.id,
      // Server-side STT fetches this URL via a service-account path; frontend
      // derives it from the MediaRef fileId. No other URL form is valid here.
      audioUrl: `https://drive.google.com/uc?id=${ch.audioMediaRef!.fileId}&export=download`,
      language: 'de', // Default to German, could be made configurable
      sectionText: ch.sectionText || '',
    }));
    onGenerateTimestamps(sections);
  };

  return (
    <div className="w-80 p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquareText size={18} className="text-violet-500" />
          <span className="font-semibold text-text-primary text-sm">Karaoke Subtitles</span>
        </div>
        <IconButton
          size="sm"
          styleMode="outline"
          onClick={onClose}
          tooltip="Close"
        >
          <X size={14} />
        </IconButton>
      </div>

      {/* Language warning for non-native locale (TR04) */}
      {activeLocale && nativeLocale && activeLocale !== nativeLocale && (
        <div className="flex items-start gap-2 px-2 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
          <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Timestamps missing for <span className="font-semibold">{activeLocale.toUpperCase()}</span>.
            Generate new timestamps for the translated audio.
          </p>
        </div>
      )}

      {/* Generate Timestamps Section */}
      <div className="space-y-2">
        <SectionHeader icon={<Sparkles size={14} />} label="Word Timestamps" />

        {timestampStatus === 'idle' && !hasTimestamps && (
          <div className="space-y-2">
            <p className="text-xs text-text-muted">
              Extract word-level timestamps from TTS audio using AI speech recognition.
            </p>
            <Button
              variant="cta"
              size="sm"
              onClick={handleGenerate}
              disabled={sectionsWithAudio.length === 0}
              className="w-full"
            >
              <Sparkles className="w-4 h-4 mr-1.5" />
              Generate Timestamps ({sectionsWithAudio.length} sections)
            </Button>
            {sectionsWithAudio.length === 0 && (
              <p className="text-xs text-amber-500">No sections have audio. Generate TTS audio first.</p>
            )}
          </div>
        )}

        {isGenerating && (
          <div className="flex items-center gap-2 py-2">
            <Loader2 className="w-4 h-4 text-violet-500 animate-spin" />
            <span className="text-xs text-text-secondary">
              {timestampStatus === 'pending' ? 'Queued...' : 'Extracting timestamps...'}
            </span>
          </div>
        )}

        {(timestampStatus === 'completed' || hasTimestamps) && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-green-500" />
              <span className="text-xs text-text-secondary">{totalWords} words extracted</span>
            </div>
            <button
              onClick={() => { onResetTimestamps(); handleGenerate(); }}
              className="text-xs text-text-muted hover:text-text-primary"
            >
              Regenerate
            </button>
          </div>
        )}

        {timestampStatus === 'error' && (
          <div className="flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-red-500" />
            <span className="text-xs text-red-500">Failed. </span>
            <button onClick={handleGenerate} className="text-xs text-violet-500 hover:underline">
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Enable Toggle (only when timestamps exist) */}
      {hasTimestamps && (
        <>
          <div className="flex items-center justify-between py-2 border-t border-border">
            <span className="text-sm text-text-primary font-medium">Enable Karaoke</span>
            <button
              onClick={() => update({ enabled: !local.enabled })}
              className={`w-10 h-5 rounded-full transition-colors relative ${
                local.enabled ? 'bg-violet-500' : 'bg-highlight'
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                  local.enabled ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {local.enabled && (
            <>
              {/* Highlight Color */}
              <div>
                <SectionHeader icon={<Sparkles size={14} />} label="Highlight Color" />
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={local.highlightColor}
                    onChange={(e) => update({ highlightColor: e.target.value })}
                    className="w-8 h-8 rounded border border-border cursor-pointer"
                  />
                  <input
                    type="text"
                    value={local.highlightColor}
                    onChange={(e) => update({ highlightColor: e.target.value })}
                    className="flex-1 text-xs px-2 py-1 rounded border border-border bg-panel text-text-primary"
                  />
                </div>
              </div>

              {/* Text Style Controls (font, text color, shadow, background) */}
              <TextStyleControls settings={textStyleSettings} onUpdate={handleTextStyleUpdate} />

              {/* Opacity */}
              <div>
                <label className="flex items-center justify-between text-xs text-text-secondary mb-1">
                  <span>Opacity</span>
                  <span>{Math.round(local.opacity * 100)}%</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={local.opacity}
                  onChange={(e) => update({ opacity: parseFloat(e.target.value) })}
                  className="w-full"
                />
              </div>

              {/* Position Y */}
              <div>
                <label className="flex items-center justify-between text-xs text-text-secondary mb-1">
                  <span>Vertical Position</span>
                  <span>{Math.round(local.positionY * 100)}%</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={local.positionY}
                  onChange={(e) => update({ positionY: parseFloat(e.target.value) })}
                  className="w-full"
                />
              </div>

              {/* Scale */}
              <div>
                <label className="flex items-center justify-between text-xs text-text-secondary mb-1">
                  <span>Scale</span>
                  <span>{Math.round(local.scale * 100)}%</span>
                </label>
                <input
                  type="range"
                  min="0.5"
                  max="2"
                  step="0.05"
                  value={local.scale}
                  onChange={(e) => update({ scale: parseFloat(e.target.value) })}
                  className="w-full"
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
