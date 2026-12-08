'use client';

/**
 * OverlayClipEditor Component
 *
 * Editor panel for overlay clip settings (position, scale, opacity)
 * and animation controls (presets, camera motion, transitions, emphasis, easing).
 * Appears when an overlay clip is selected in the timeline.
 *
 * @since Overlay Track Feature (expanded with animation alignment)
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { X, Layers, Move, Maximize, Eye, Sparkles, Vibrate, Heart, ArrowDownToLine, Wind, RotateCw } from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { formatTime } from '../utils/timeUtils';
import { useClipAnimation } from '../hooks/useClipAnimation';
import { PresetSelector } from './PresetSelector';
import { PositionPicker } from './PositionPicker';
import { ScaleSlider } from './ScaleSlider';
import { EasingSelector } from './EasingSelector';
import type { OverlayClipEditorProps, OverlaySettings, EmphasisType } from '../TimelineEditor.types';
import type { ImageTransitionType } from '../config/transitionRegistry';
import { EMPHASIS_CONSTRAINTS } from '../config/animationPresets';
import {
  getEntryTransitions,
  getExitTransitions,
  getTransitionDescriptor,
  TRANSITION_DURATION_CONSTRAINTS,
} from '../config/transitionRegistry';

// ============================================================================
// Component
// ============================================================================

export function OverlayClipEditor({
  clip,
  settings,
  onUpdate,
  onAnimationUpdate,
  onClose,
}: OverlayClipEditorProps) {
  // Local state to avoid prop-drilling on every slider change
  const [localSettings, setLocalSettings] = useState<OverlaySettings>(settings);

  // Sync local state when external settings change (e.g. different clip selected)
  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  // Push updates to parent
  const updateSettings = useCallback(
    (updates: Partial<OverlaySettings>) => {
      const newSettings = { ...localSettings, ...updates };
      setLocalSettings(newSettings);
      onUpdate(newSettings);
    },
    [localSettings, onUpdate]
  );

  // Position X
  const handlePositionXChange = useCallback(
    (value: number) => {
      updateSettings({ positionX: Math.max(0, Math.min(1, value)) });
    },
    [updateSettings]
  );

  // Position Y
  const handlePositionYChange = useCallback(
    (value: number) => {
      updateSettings({ positionY: Math.max(0, Math.min(1, value)) });
    },
    [updateSettings]
  );

  // Scale
  const handleScaleChange = useCallback(
    (value: number) => {
      updateSettings({ scale: Math.max(0.1, Math.min(3, value)) });
    },
    [updateSettings]
  );

  // Opacity
  const handleOpacityChange = useCallback(
    (value: number) => {
      updateSettings({ opacity: Math.max(0, Math.min(1, value)) });
    },
    [updateSettings]
  );

  // Reset to center
  const handleResetPosition = useCallback(() => {
    updateSettings({ positionX: 0.5, positionY: 0.5 });
  }, [updateSettings]);

  // ========================================
  // Animation (reusing useClipAnimation hook)
  // ========================================

  const {
    animation,
    presets,
    emphasisPresets,
    selectPreset,
    setStartPosition,
    setEndPosition,
    setStartScale,
    setEndScale,
    setEasing,
    setEntryTransition,
    setExitTransition,
    setEmphasis,
    setEmphasisIntensity,
    setEmphasisSpeed,
  } = useClipAnimation({ clip, onUpdate: onAnimationUpdate });

  const entryTransitions = useMemo(() => getEntryTransitions(), []);
  const exitTransitions = useMemo(() => getExitTransitions(), []);

  const currentEntryType: ImageTransitionType = animation.entryTransition?.type ?? 'none';
  const currentExitType: ImageTransitionType = animation.exitTransition?.type ?? 'none';

  // Handle entry transition type change
  const handleEntryTypeChange = useCallback((type: ImageTransitionType) => {
    if (type === 'none') {
      setEntryTransition(null);
    } else {
      const descriptor = getTransitionDescriptor(type);
      setEntryTransition({
        type,
        duration: animation.entryTransition?.duration ?? descriptor.defaultDuration,
      });
    }
  }, [animation.entryTransition, setEntryTransition]);

  // Handle exit transition type change
  const handleExitTypeChange = useCallback((type: ImageTransitionType) => {
    if (type === 'none') {
      setExitTransition(null);
    } else {
      const descriptor = getTransitionDescriptor(type);
      setExitTransition({
        type,
        duration: animation.exitTransition?.duration ?? descriptor.defaultDuration,
      });
    }
  }, [animation.exitTransition, setExitTransition]);

  // Handle entry transition duration change
  const handleEntryDurationChange = useCallback((duration: number) => {
    if (!animation.entryTransition) return;
    setEntryTransition({ ...animation.entryTransition, duration });
  }, [animation.entryTransition, setEntryTransition]);

  // Handle exit transition duration change
  const handleExitDurationChange = useCallback((duration: number) => {
    if (!animation.exitTransition) return;
    setExitTransition({ ...animation.exitTransition, duration });
  }, [animation.exitTransition, setExitTransition]);

  const EMPHASIS_ICONS: Record<EmphasisType, React.ReactNode> = {
    shake: <Vibrate size={18} />,
    pulse: <Heart size={18} />,
    'bounce-in': <ArrowDownToLine size={18} />,
    drift: <Wind size={18} />,
    wobble: <RotateCw size={18} />,
  };

  return (
    <div data-testid="overlay-clip-editor" className="bg-panel w-80 h-full overflow-y-auto">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-border bg-panel">
        <div className="flex items-center gap-2">
          <Layers size={18} className="text-amber-400" />
          <h3 className="text-text-primary font-medium">Overlay Settings</h3>
        </div>
        <IconButton
          onClick={onClose}
          size="sm"
          styleMode="outline"
          aria-label="Close overlay editor"
        >
          <X size={14} />
        </IconButton>
      </div>

      <div className="p-4 space-y-5">
        {/* Clip Info */}
        <div className="flex items-center gap-3 p-2 bg-surface rounded-md">
          <div className="w-10 h-10 rounded overflow-hidden bg-black/10 flex-shrink-0">
            <img
              // eslint-disable-next-line no-restricted-syntax -- overlayUrl is a Supabase signed URL from the overlay-effects bucket.
              src={clip.overlayUrl}
              alt={clip.title}
              className="w-full h-full object-contain"
            />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-text-primary text-sm font-medium truncate">
              {clip.title}
            </div>
            <div className="text-text-muted text-xs">
              {formatTime(clip.duration)} · {clip.category}
            </div>
          </div>
        </div>

        {/* Position Control */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="flex items-center gap-2 text-text-secondary text-sm font-medium">
              <Move size={14} />
              Position
            </label>
            <button
              onClick={handleResetPosition}
              className="text-xs text-text-muted hover:text-text-primary transition-colors"
            >
              Center
            </button>
          </div>

          {/* X Position */}
          <div className="flex items-center gap-3 mb-2">
            <span className="text-text-muted text-xs w-4">X</span>
            <div className="flex-1">
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={localSettings.positionX}
                onChange={(e) => handlePositionXChange(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
              />
            </div>
            <span className="text-text-muted text-xs w-10 text-right">
              {Math.round(localSettings.positionX * 100)}%
            </span>
          </div>

          {/* Y Position */}
          <div className="flex items-center gap-3">
            <span className="text-text-muted text-xs w-4">Y</span>
            <div className="flex-1">
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={localSettings.positionY}
                onChange={(e) => handlePositionYChange(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
              />
            </div>
            <span className="text-text-muted text-xs w-10 text-right">
              {Math.round(localSettings.positionY * 100)}%
            </span>
          </div>
        </div>

        {/* Scale Control */}
        <div>
          <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
            <Maximize size={14} />
            Scale
          </label>
          <div className="flex items-center gap-3">
            <div className="flex gap-1">
              {[0.5, 1.0, 1.5, 2.0].map((s) => (
                <button
                  key={s}
                  onClick={() => handleScaleChange(s)}
                  className={`px-2 py-1 text-xs rounded-md transition-colors ${
                    localSettings.scale === s
                      ? 'bg-amber-500 text-white'
                      : 'bg-surface text-text-primary hover:bg-highlight-hover'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2">
            <input
              type="range"
              min={0.1}
              max={3}
              step={0.05}
              value={localSettings.scale}
              onChange={(e) => handleScaleChange(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
            />
          </div>
        </div>

        {/* Opacity Control */}
        <div>
          <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
            <Eye size={14} />
            Opacity
          </label>
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={localSettings.opacity}
                onChange={(e) => handleOpacityChange(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
              />
            </div>
            <span className="text-text-muted text-xs w-10 text-right">
              {Math.round(localSettings.opacity * 100)}%
            </span>
          </div>
        </div>

        {/* ============ Animation Section ============ */}
        <div className="border-t border-border pt-5">
          <div className="flex items-center gap-2 mb-4">
            <Sparkles size={16} className="text-amber-400" />
            <h4 className="text-text-primary text-sm font-medium">Animation</h4>
          </div>

          {/* Preset Selector */}
          <div className="mb-4">
            <label className="block text-text-secondary text-sm font-medium mb-2">
              Preset
            </label>
            <PresetSelector
              presets={presets}
              selectedPreset={animation.preset}
              onSelect={selectPreset}
            />
          </div>

          {/* Camera Movement (Position Pickers) */}
          <div className="mb-4">
            <label className="block text-text-secondary text-sm font-medium mb-2">
              Camera Movement
            </label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-text-muted text-xs mb-1 text-center">Start</div>
                <PositionPicker
                  position={animation.startPosition}
                  onChange={setStartPosition}
                  imageUrl={clip.overlayUrl}
                />
              </div>
              <div>
                <div className="text-text-muted text-xs mb-1 text-center">End</div>
                <PositionPicker
                  position={animation.endPosition}
                  onChange={setEndPosition}
                  imageUrl={clip.overlayUrl}
                />
              </div>
            </div>
          </div>

          {/* Zoom (Scale Sliders) */}
          <div className="mb-4">
            <label className="block text-text-secondary text-sm font-medium mb-2">
              Zoom
            </label>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs text-text-muted mb-1">
                  <span>Start Zoom</span>
                  <span className="font-medium">{Math.round(animation.startScale * 100)}%</span>
                </div>
                <ScaleSlider
                  value={animation.startScale}
                  onChange={setStartScale}
                />
              </div>
              <div>
                <div className="flex justify-between text-xs text-text-muted mb-1">
                  <span>End Zoom</span>
                  <span className="font-medium">{Math.round(animation.endScale * 100)}%</span>
                </div>
                <ScaleSlider
                  value={animation.endScale}
                  onChange={setEndScale}
                />
              </div>
            </div>
          </div>

          {/* Easing */}
          <div className="mb-4">
            <label className="block text-text-secondary text-sm font-medium mb-2">
              Easing
            </label>
            <EasingSelector
              value={animation.easing}
              onChange={setEasing}
            />
          </div>

          {/* Transitions */}
          <div className="mb-4">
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
                  className="w-full px-2 py-1.5 text-sm rounded-md bg-surface border border-border text-text-primary focus:ring-1 focus:ring-amber-500 focus:border-amber-500"
                >
                  {entryTransitions.map((d) => (
                    <option key={d.type} value={d.type}>{d.label}</option>
                  ))}
                </select>
                {currentEntryType !== 'none' && animation.entryTransition && (
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-text-muted text-xs">Duration</span>
                    <input
                      type="range"
                      min={TRANSITION_DURATION_CONSTRAINTS.min}
                      max={TRANSITION_DURATION_CONSTRAINTS.max}
                      step={TRANSITION_DURATION_CONSTRAINTS.step}
                      value={animation.entryTransition.duration}
                      onChange={(e) => handleEntryDurationChange(parseFloat(e.target.value))}
                      className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                    />
                    <span className="text-text-muted text-xs w-10 text-right">
                      {animation.entryTransition.duration.toFixed(1)}s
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
                  className="w-full px-2 py-1.5 text-sm rounded-md bg-surface border border-border text-text-primary focus:ring-1 focus:ring-amber-500 focus:border-amber-500"
                >
                  {exitTransitions.map((d) => (
                    <option key={d.type} value={d.type}>{d.label}</option>
                  ))}
                </select>
                {currentExitType !== 'none' && animation.exitTransition && (
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-text-muted text-xs">Duration</span>
                    <input
                      type="range"
                      min={TRANSITION_DURATION_CONSTRAINTS.min}
                      max={TRANSITION_DURATION_CONSTRAINTS.max}
                      step={TRANSITION_DURATION_CONSTRAINTS.step}
                      value={animation.exitTransition.duration}
                      onChange={(e) => handleExitDurationChange(parseFloat(e.target.value))}
                      className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                    />
                    <span className="text-text-muted text-xs w-10 text-right">
                      {animation.exitTransition.duration.toFixed(1)}s
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Emphasis Effects */}
          <div className="mb-4">
            <label className="block text-text-secondary text-sm font-medium mb-2">
              Emphasis Effect
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {/* "None" button */}
              <button
                type="button"
                onClick={() => setEmphasis(null)}
                className={`
                  flex flex-col items-center gap-1.5 px-2 py-2.5 rounded-lg
                  transition-all text-center border-2
                  ${!animation.emphasis
                    ? 'bg-amber-500/15 border-amber-500 text-amber-500'
                    : 'bg-surface border-transparent text-text-muted hover:bg-highlight-hover hover:border-border'
                  }
                `}
              >
                <X size={18} />
                <span className="text-[11px] font-medium">None</span>
              </button>
              {emphasisPresets.map((preset) => {
                const isActive = animation.emphasis?.type === preset.id;
                return (
                  <RichTooltip key={preset.id} content={preset.description} size="compact">
                    <button
                      type="button"
                      onClick={() => setEmphasis(preset.id)}
                      className={`
                        flex flex-col items-center gap-1.5 px-2 py-2.5 rounded-lg
                        transition-all text-center border-2
                        ${isActive
                          ? 'bg-accent-mint/15 border-accent-mint text-accent-mint'
                          : 'bg-surface border-transparent text-text-secondary hover:bg-highlight-hover hover:border-border'
                        }
                      `}
                    >
                      <span className={isActive ? 'text-accent-mint' : ''}>{EMPHASIS_ICONS[preset.id]}</span>
                      <span className="text-[11px] font-medium">{preset.label}</span>
                    </button>
                  </RichTooltip>
                );
              })}
            </div>

            {/* Intensity & Speed sliders (visible when emphasis is active) */}
            {animation.emphasis && (
              <div className="mt-3 space-y-3">
                <div>
                  <div className="flex justify-between text-xs text-text-muted mb-1">
                    <span>Intensity</span>
                    <span className="font-medium">{Math.round(animation.emphasis.intensity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={EMPHASIS_CONSTRAINTS.intensity.min}
                    max={EMPHASIS_CONSTRAINTS.intensity.max}
                    step={EMPHASIS_CONSTRAINTS.intensity.step}
                    value={animation.emphasis.intensity}
                    onChange={(e) => setEmphasisIntensity(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-text-muted mb-1">
                    <span>Speed</span>
                    <span className="font-medium">{animation.emphasis.speed.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={EMPHASIS_CONSTRAINTS.speed.min}
                    max={EMPHASIS_CONSTRAINTS.speed.max}
                    step={EMPHASIS_CONSTRAINTS.speed.step}
                    value={animation.emphasis.speed}
                    onChange={(e) => setEmphasisSpeed(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-amber-500"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Combined Summary */}
        <div className="p-3 bg-surface rounded-md">
          <div className="text-text-muted text-xs font-medium mb-2">Overlay Summary</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-text-muted">Position: </span>
              <span className="text-text-primary">
                {Math.round(localSettings.positionX * 100)}%, {Math.round(localSettings.positionY * 100)}%
              </span>
            </div>
            <div>
              <span className="text-text-muted">Scale: </span>
              <span className="text-text-primary">{localSettings.scale.toFixed(1)}x</span>
            </div>
            <div>
              <span className="text-text-muted">Opacity: </span>
              <span className="text-text-primary">{Math.round(localSettings.opacity * 100)}%</span>
            </div>
            <div>
              <span className="text-text-muted">Duration: </span>
              <span className="text-text-primary">{formatTime(clip.duration)}</span>
            </div>
            {animation.preset !== 'ken-burns' && (
              <div className="col-span-2">
                <span className="text-text-muted">Preset: </span>
                <span className="text-text-primary">{animation.preset}</span>
              </div>
            )}
            {animation.entryTransition && (
              <div className="col-span-2">
                <span className="text-text-muted">Entry: </span>
                <span className="text-text-primary">
                  {getTransitionDescriptor(animation.entryTransition.type).label} ({animation.entryTransition.duration.toFixed(1)}s)
                </span>
              </div>
            )}
            {animation.exitTransition && (
              <div className="col-span-2">
                <span className="text-text-muted">Exit: </span>
                <span className="text-text-primary">
                  {getTransitionDescriptor(animation.exitTransition.type).label} ({animation.exitTransition.duration.toFixed(1)}s)
                </span>
              </div>
            )}
            {animation.emphasis && (
              <div className="col-span-2">
                <span className="text-text-muted">Emphasis: </span>
                <span className="text-text-primary">
                  {animation.emphasis.type} ({Math.round(animation.emphasis.intensity * 100)}%, {animation.emphasis.speed.toFixed(1)}x)
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
