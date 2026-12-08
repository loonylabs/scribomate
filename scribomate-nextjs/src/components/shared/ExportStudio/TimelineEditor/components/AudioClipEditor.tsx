'use client';

/**
 * AudioClipEditor Component
 *
 * Unified editor panel for audio clip settings (SFX, Music, TTS).
 * Appears when an audio clip is selected in the timeline.
 * Follows the VideoClipEditor pattern.
 *
 * Shared controls: Volume, Speed, Fade In/Out.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { X, Volume2, VolumeX, Music, Mic, Gauge } from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { formatTime } from '../utils/timeUtils';
import type { AudioClipEditorProps, AudioSettings, FadeConfig } from '../TimelineEditor.types';

// ============================================================================
// Icon + Label mapping per clip type
// ============================================================================

const CLIP_TYPE_UI = {
  sfx: { icon: Volume2, label: 'Sound Effect', accentClass: 'text-accent-mint' },
  music: { icon: Music, label: 'Music', accentClass: 'text-violet-400' },
  tts: { icon: Mic, label: 'Audio', accentClass: 'text-accent-violet' },
} as const;

// ============================================================================
// Component
// ============================================================================

export function AudioClipEditor({
  clipType,
  title,
  duration,
  settings,
  onUpdate,
  onClose,
}: AudioClipEditorProps) {
  // Local state to avoid prop-drilling on every slider change
  const [localSettings, setLocalSettings] = useState<AudioSettings>(settings);

  // Sync local state when external settings change (e.g. different clip selected)
  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  // Push updates to parent
  const updateSettings = useCallback(
    (updates: Partial<AudioSettings>) => {
      const newSettings = { ...localSettings, ...updates };
      setLocalSettings(newSettings);
      onUpdate(newSettings);
    },
    [localSettings, onUpdate]
  );

  // Volume
  const handleVolumeChange = useCallback(
    (value: number) => {
      updateSettings({ volume: Math.max(0, Math.min(1, value)) });
    },
    [updateSettings]
  );

  const isMuted = localSettings.volume === 0;

  const handleMuteToggle = useCallback(() => {
    updateSettings({ volume: isMuted ? 1.0 : 0 });
  }, [isMuted, updateSettings]);

  // Speed
  const handleSpeedChange = useCallback(
    (value: number) => {
      updateSettings({ playbackRate: Math.max(0.5, Math.min(2, value)) });
    },
    [updateSettings]
  );

  // Dynamic maxima for fade sliders: fadeIn + fadeOut must fit inside the clip duration.
  // Hard cap at 2s to keep the slider range usable for short clips.
  const FADE_HARD_CAP = 2;
  const currentFadeOut = localSettings.fadeOut?.duration ?? 0;
  const currentFadeIn = localSettings.fadeIn?.duration ?? 0;
  const fadeInMax = Math.max(0.1, Math.min(FADE_HARD_CAP, duration - currentFadeOut));
  const fadeOutMax = Math.max(0.1, Math.min(FADE_HARD_CAP, duration - currentFadeIn));

  // Fade In
  const handleFadeInChange = useCallback(
    (fadeIn: FadeConfig | null) => {
      updateSettings({ fadeIn: fadeIn ?? undefined });
    },
    [updateSettings]
  );

  // Fade Out
  const handleFadeOutChange = useCallback(
    (fadeOut: FadeConfig | null) => {
      updateSettings({ fadeOut: fadeOut ?? undefined });
    },
    [updateSettings]
  );

  // UI config for this clip type
  const ui = CLIP_TYPE_UI[clipType];
  const TypeIcon = ui.icon;

  return (
    <div data-testid="audio-clip-editor" className="bg-panel w-80 h-full">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-border bg-panel">
        <div className="flex items-center gap-2">
          <TypeIcon size={18} className={ui.accentClass} />
          <h3 className="text-text-primary font-medium">{ui.label} Settings</h3>
        </div>
        <IconButton
          onClick={onClose}
          size="sm"
          styleMode="outline"
          aria-label="Close audio editor"
        >
          <X size={14} />
        </IconButton>
      </div>

      <div className="p-4 space-y-5">
        {/* Clip Info */}
        <div className="flex items-center gap-3 p-2 bg-surface rounded-md">
          <div className={`w-10 h-10 rounded flex items-center justify-center ${
            clipType === 'sfx' ? 'bg-accent-mint/20' : 'bg-violet-500/20'
          }`}>
            <TypeIcon size={18} className={ui.accentClass} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-text-primary text-sm font-medium truncate">
              {title}
            </div>
            <div className="text-text-muted text-xs">
              {formatTime(duration)}
            </div>
          </div>
        </div>

        {/* Volume Control */}
        <div>
          <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
            {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            Volume
          </label>
          <div className="flex items-center gap-3">
            <RichTooltip content={isMuted ? 'Unmute' : 'Mute'} size="compact">
              <button
                onClick={handleMuteToggle}
                className={`p-2 rounded-md transition-colors ${
                  isMuted
                    ? 'bg-red-500/20 text-red-400'
                    : 'bg-surface text-text-primary hover:bg-highlight-hover'
                }`}
              >
                {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
            </RichTooltip>
            <div className="flex-1">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={localSettings.volume}
                onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint"
              />
            </div>
            <span className="text-text-muted text-xs w-10 text-right">
              {Math.round(localSettings.volume * 100)}%
            </span>
          </div>
        </div>

        {/* Playback Speed */}
        <div>
          <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
            <Gauge size={14} />
            Playback Speed
          </label>
          <div className="flex items-center gap-2">
            <div className="flex gap-1">
              {[0.5, 1.0, 1.5, 2.0].map((rate) => (
                <button
                  key={rate}
                  onClick={() => handleSpeedChange(rate)}
                  className={`px-2 py-1 text-xs rounded-md transition-colors ${
                    localSettings.playbackRate === rate
                      ? 'bg-accent-mint text-white'
                      : 'bg-surface text-text-primary hover:bg-highlight-hover'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2">
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.1}
              value={localSettings.playbackRate}
              onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint"
            />
          </div>
        </div>

        {/* Fade Effects */}
        <div>
          <label className="block text-text-secondary text-sm font-medium mb-2">
            Fade Effects
          </label>
          <div className="space-y-3">
            {/* Fade In */}
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!localSettings.fadeIn}
                  onChange={(e) => {
                    if (e.target.checked) {
                      const initial = Math.min(0.5, fadeInMax);
                      handleFadeInChange({ duration: initial, type: 'opacity' });
                    } else {
                      handleFadeInChange(null);
                    }
                  }}
                  className="w-4 h-4 rounded border-border text-accent-mint focus:ring-accent-mint"
                />
                <span className="text-text-primary text-sm">Fade In</span>
              </label>
              {localSettings.fadeIn && (
                <div className="flex items-center gap-2 flex-1">
                  <input
                    type="range"
                    min={0.1}
                    max={fadeInMax}
                    step={0.1}
                    value={Math.min(localSettings.fadeIn.duration, fadeInMax)}
                    onChange={(e) =>
                      handleFadeInChange({ duration: parseFloat(e.target.value), type: 'opacity' })
                    }
                    className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint"
                  />
                  <span className="text-text-muted text-xs w-10 text-right">
                    {localSettings.fadeIn.duration.toFixed(1)}s
                  </span>
                </div>
              )}
            </div>

            {/* Fade Out */}
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!localSettings.fadeOut}
                  onChange={(e) => {
                    if (e.target.checked) {
                      const initial = Math.min(0.5, fadeOutMax);
                      handleFadeOutChange({ duration: initial, type: 'opacity' });
                    } else {
                      handleFadeOutChange(null);
                    }
                  }}
                  className="w-4 h-4 rounded border-border text-accent-mint focus:ring-accent-mint"
                />
                <span className="text-text-primary text-sm">Fade Out</span>
              </label>
              {localSettings.fadeOut && (
                <div className="flex items-center gap-2 flex-1">
                  <input
                    type="range"
                    min={0.1}
                    max={fadeOutMax}
                    step={0.1}
                    value={Math.min(localSettings.fadeOut.duration, fadeOutMax)}
                    onChange={(e) =>
                      handleFadeOutChange({ duration: parseFloat(e.target.value), type: 'opacity' })
                    }
                    className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint"
                  />
                  <span className="text-text-muted text-xs w-10 text-right">
                    {localSettings.fadeOut.duration.toFixed(1)}s
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Settings Summary */}
        <div className="p-3 bg-surface rounded-md">
          <div className="text-text-muted text-xs font-medium mb-2">Audio Summary</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-text-muted">Volume: </span>
              <span className="text-text-primary">
                {Math.round(localSettings.volume * 100)}%
              </span>
            </div>
            <div>
              <span className="text-text-muted">Speed: </span>
              <span className="text-text-primary">{localSettings.playbackRate}x</span>
            </div>
            <div>
              <span className="text-text-muted">Duration: </span>
              <span className="text-text-primary">{formatTime(duration)}</span>
            </div>
            {(localSettings.fadeIn || localSettings.fadeOut) && (
              <div className="col-span-2">
                <span className="text-text-muted">Fade: </span>
                <span className="text-text-primary">
                  {localSettings.fadeIn && `In ${localSettings.fadeIn.duration}s`}
                  {localSettings.fadeIn && localSettings.fadeOut && ' / '}
                  {localSettings.fadeOut && `Out ${localSettings.fadeOut.duration}s`}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
