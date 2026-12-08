'use client';

/**
 * VideoClipEditor Component
 *
 * Editor panel for configuring video clip settings.
 * Appears when a video clip is selected in the timeline.
 *
 * Story 6: Video Clip support in Timeline Editor.
 * Updated: Aligned transitions with image clip system (entry/exit transition dropdowns).
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { X, Video, Volume2, VolumeX, Scissors, Gauge } from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { formatTime } from '../utils/timeUtils';
import { GDriveImage } from '@/components/shared/GDriveImage';
import type { VideoClipEditorProps, VideoClipSettings } from '../TimelineEditor.types';
import { getDefaultVideoSettings } from '../config/clipRegistry';
import {
  getEntryTransitions,
  getExitTransitions,
  getTransitionDescriptor,
  TRANSITION_DURATION_CONSTRAINTS,
  type ImageTransitionType,
  type ImageTransitionConfig,
} from '../config/transitionRegistry';

/**
 * VideoClipEditor provides a comprehensive UI for configuring
 * video clip settings: trimming, volume, playback rate, and transitions.
 */
export function VideoClipEditor({
  clip,
  onUpdate,
  onClose,
}: VideoClipEditorProps) {
  // Initialize settings from clip or defaults
  const [settings, setSettings] = useState<VideoClipSettings>(() => {
    if (clip.videoSettings) {
      return clip.videoSettings;
    }
    // Use clip duration as original duration if not specified
    return getDefaultVideoSettings(clip.duration);
  });

  // Sync with clip changes
  useEffect(() => {
    if (clip.videoSettings) {
      setSettings(clip.videoSettings);
    }
  }, [clip.videoSettings]);

  // Update parent when settings change
  const updateSettings = useCallback((updates: Partial<VideoClipSettings>) => {
    const newSettings = { ...settings, ...updates };
    setSettings(newSettings);
    onUpdate(clip.id, newSettings);
  }, [settings, clip.id, onUpdate]);

  // Handle trim start change
  const handleTrimStartChange = useCallback((value: number) => {
    const clampedValue = Math.max(0, Math.min(value, settings.trimEnd - 0.1));
    updateSettings({ trimStart: clampedValue });
  }, [settings.trimEnd, updateSettings]);

  // Handle trim end change
  const handleTrimEndChange = useCallback((value: number) => {
    const clampedValue = Math.max(settings.trimStart + 0.1, Math.min(value, settings.originalDuration));
    updateSettings({ trimEnd: clampedValue });
  }, [settings.trimStart, settings.originalDuration, updateSettings]);

  // Handle volume change
  const handleVolumeChange = useCallback((value: number) => {
    updateSettings({ volume: Math.max(0, Math.min(1, value)) });
  }, [updateSettings]);

  // Handle mute toggle
  const handleMuteToggle = useCallback(() => {
    updateSettings({ muted: !settings.muted });
  }, [settings.muted, updateSettings]);

  // Handle playback rate change
  const handlePlaybackRateChange = useCallback((value: number) => {
    updateSettings({ playbackRate: Math.max(0.5, Math.min(2, value)) });
  }, [updateSettings]);

  // Transition lists
  const entryTransitions = useMemo(() => getEntryTransitions(), []);
  const exitTransitions = useMemo(() => getExitTransitions(), []);

  const currentEntryType: ImageTransitionType = settings.entryTransition?.type ?? 'none';
  const currentExitType: ImageTransitionType = settings.exitTransition?.type ?? 'none';

  // Handle entry transition type change
  const handleEntryTypeChange = useCallback((type: ImageTransitionType) => {
    if (type === 'none') {
      updateSettings({ entryTransition: undefined });
    } else {
      const descriptor = getTransitionDescriptor(type);
      updateSettings({
        entryTransition: {
          type,
          duration: settings.entryTransition?.duration ?? descriptor.defaultDuration,
        },
      });
    }
  }, [settings.entryTransition, updateSettings]);

  // Handle exit transition type change
  const handleExitTypeChange = useCallback((type: ImageTransitionType) => {
    if (type === 'none') {
      updateSettings({ exitTransition: undefined });
    } else {
      const descriptor = getTransitionDescriptor(type);
      updateSettings({
        exitTransition: {
          type,
          duration: settings.exitTransition?.duration ?? descriptor.defaultDuration,
        },
      });
    }
  }, [settings.exitTransition, updateSettings]);

  // Handle entry transition duration change
  const handleEntryDurationChange = useCallback((duration: number) => {
    if (!settings.entryTransition) return;
    updateSettings({ entryTransition: { ...settings.entryTransition, duration } });
  }, [settings.entryTransition, updateSettings]);

  // Handle exit transition duration change
  const handleExitDurationChange = useCallback((duration: number) => {
    if (!settings.exitTransition) return;
    updateSettings({ exitTransition: { ...settings.exitTransition, duration } });
  }, [settings.exitTransition, updateSettings]);

  // Calculate effective duration after trim
  const effectiveDuration = (settings.trimEnd - settings.trimStart) / settings.playbackRate;

  return (
    <div
      data-testid="video-clip-editor"
      className="bg-panel w-80 h-full"
    >
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-border bg-panel">
        <div className="flex items-center gap-2">
          <Video size={18} className="text-accent-mint" />
          <h3 className="text-text-primary font-medium">Video Settings</h3>
        </div>
        <IconButton
          onClick={onClose}
          size="sm"
          styleMode="outline"
          aria-label="Close video editor"
        >
          <X size={14} />
        </IconButton>
      </div>

      <div className="p-4 space-y-5">
        {/* Clip Info */}
        <div className="flex items-center gap-3 p-2 bg-surface rounded-md">
          {clip.thumbnailUrl ? (
            <GDriveImage
              src={clip.thumbnailUrl}
              alt={clip.title}
              className="w-12 h-8 object-cover rounded"
            />
          ) : (
            <div className="w-12 h-8 bg-accent-mint/20 rounded flex items-center justify-center">
              <Video size={16} className="text-accent-mint" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="text-text-primary text-sm font-medium truncate">
              {clip.title}
            </div>
            <div className="text-text-muted text-xs">
              {formatTime(effectiveDuration)} (from {formatTime(settings.originalDuration)})
            </div>
          </div>
        </div>

        {/* Trim Controls */}
        <div>
          <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-3">
            <Scissors size={14} />
            Trim
          </label>
          <div className="space-y-3">
            {/* Trim Start */}
            <div>
              <div className="flex justify-between text-xs text-text-muted mb-1">
                <span>Start</span>
                <span className="font-medium">{formatTime(settings.trimStart)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={settings.originalDuration}
                step={0.1}
                value={settings.trimStart}
                onChange={(e) => handleTrimStartChange(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint"
              />
            </div>

            {/* Trim End */}
            <div>
              <div className="flex justify-between text-xs text-text-muted mb-1">
                <span>End</span>
                <span className="font-medium">{formatTime(settings.trimEnd)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={settings.originalDuration}
                step={0.1}
                value={settings.trimEnd}
                onChange={(e) => handleTrimEndChange(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint"
              />
            </div>

            {/* Trim Preview */}
            <div className="relative h-2 bg-surface rounded-full overflow-hidden">
              <div
                className="absolute h-full bg-accent-mint/30"
                style={{
                  left: `${(settings.trimStart / settings.originalDuration) * 100}%`,
                  width: `${((settings.trimEnd - settings.trimStart) / settings.originalDuration) * 100}%`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Volume Control */}
        <div>
          <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
            {settings.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            Volume
          </label>
          <div className="flex items-center gap-3">
            <RichTooltip content={settings.muted ? 'Unmute' : 'Mute'} size="compact">
              <button
                onClick={handleMuteToggle}
                className={`p-2 rounded-md transition-colors ${
                  settings.muted
                    ? 'bg-red-500/20 text-red-400'
                    : 'bg-surface text-text-primary hover:bg-highlight-hover'
                }`}
              >
                {settings.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
            </RichTooltip>
            <div className="flex-1">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.muted ? 0 : settings.volume}
                onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                disabled={settings.muted}
                className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint disabled:opacity-50"
              />
            </div>
            <span className="text-text-muted text-xs w-10 text-right">
              {settings.muted ? '0%' : `${Math.round(settings.volume * 100)}%`}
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
            {/* Preset buttons */}
            <div className="flex gap-1">
              {[0.5, 1.0, 1.5, 2.0].map((rate) => (
                <button
                  key={rate}
                  onClick={() => handlePlaybackRateChange(rate)}
                  className={`px-2 py-1 text-xs rounded-md transition-colors ${
                    settings.playbackRate === rate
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
              value={settings.playbackRate}
              onChange={(e) => handlePlaybackRateChange(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint"
            />
          </div>
        </div>

        {/* Transitions */}
        <div>
          <label className="block text-text-secondary text-sm font-medium mb-2">
            Transitions
          </label>
          <div className="space-y-3">
            {/* Entry Transition */}
            <div>
              <div className="text-text-muted text-xs mb-1">Entry Transition</div>
              <select
                value={currentEntryType}
                onChange={(e) => handleEntryTypeChange(e.target.value as ImageTransitionType)}
                className="w-full px-2 py-1.5 text-sm rounded-md bg-surface border border-border text-text-primary focus:ring-1 focus:ring-accent-mint focus:border-accent-mint"
              >
                {entryTransitions.map((d) => (
                  <option key={d.type} value={d.type}>{d.label}</option>
                ))}
              </select>
              {currentEntryType !== 'none' && settings.entryTransition && (
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="text-text-muted text-xs">Duration</span>
                  <input
                    type="range"
                    min={TRANSITION_DURATION_CONSTRAINTS.min}
                    max={TRANSITION_DURATION_CONSTRAINTS.max}
                    step={TRANSITION_DURATION_CONSTRAINTS.step}
                    value={settings.entryTransition.duration}
                    onChange={(e) => handleEntryDurationChange(parseFloat(e.target.value))}
                    className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint"
                  />
                  <span className="text-text-muted text-xs w-10 text-right">
                    {settings.entryTransition.duration.toFixed(1)}s
                  </span>
                </div>
              )}
            </div>

            {/* Exit Transition */}
            <div>
              <div className="text-text-muted text-xs mb-1">Exit Transition</div>
              <select
                value={currentExitType}
                onChange={(e) => handleExitTypeChange(e.target.value as ImageTransitionType)}
                className="w-full px-2 py-1.5 text-sm rounded-md bg-surface border border-border text-text-primary focus:ring-1 focus:ring-accent-mint focus:border-accent-mint"
              >
                {exitTransitions.map((d) => (
                  <option key={d.type} value={d.type}>{d.label}</option>
                ))}
              </select>
              {currentExitType !== 'none' && settings.exitTransition && (
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="text-text-muted text-xs">Duration</span>
                  <input
                    type="range"
                    min={TRANSITION_DURATION_CONSTRAINTS.min}
                    max={TRANSITION_DURATION_CONSTRAINTS.max}
                    step={TRANSITION_DURATION_CONSTRAINTS.step}
                    value={settings.exitTransition.duration}
                    onChange={(e) => handleExitDurationChange(parseFloat(e.target.value))}
                    className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-mint"
                  />
                  <span className="text-text-muted text-xs w-10 text-right">
                    {settings.exitTransition.duration.toFixed(1)}s
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Settings Summary */}
        <div className="p-3 bg-surface rounded-md">
          <div className="text-text-muted text-xs font-medium mb-2">Video Summary</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-text-muted">Trim: </span>
              <span className="text-text-primary">
                {formatTime(settings.trimStart)} - {formatTime(settings.trimEnd)}
              </span>
            </div>
            <div>
              <span className="text-text-muted">Speed: </span>
              <span className="text-text-primary">{settings.playbackRate}x</span>
            </div>
            <div>
              <span className="text-text-muted">Volume: </span>
              <span className="text-text-primary">
                {settings.muted ? 'Muted' : `${Math.round(settings.volume * 100)}%`}
              </span>
            </div>
            <div>
              <span className="text-text-muted">Duration: </span>
              <span className="text-text-primary">{formatTime(effectiveDuration)}</span>
            </div>
            <div className="col-span-2">
              <span className="text-text-muted">Entry: </span>
              <span className="text-text-primary">
                {settings.entryTransition
                  ? `${getTransitionDescriptor(settings.entryTransition.type).label} (${settings.entryTransition.duration.toFixed(1)}s)`
                  : 'None'}
              </span>
            </div>
            <div className="col-span-2">
              <span className="text-text-muted">Exit: </span>
              <span className="text-text-primary">
                {settings.exitTransition
                  ? `${getTransitionDescriptor(settings.exitTransition.type).label} (${settings.exitTransition.duration.toFixed(1)}s)`
                  : 'None'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
