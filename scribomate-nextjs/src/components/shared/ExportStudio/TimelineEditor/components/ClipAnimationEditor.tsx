'use client';

/**
 * ClipAnimationEditor Component
 *
 * Main editor panel for configuring clip animations.
 * Appears when a clip is selected in the timeline.
 *
 * Story 4: Animation System
 */

import React, { useCallback, useMemo } from 'react';
import { X, Sparkles, Vibrate, Heart, ArrowDownToLine, Wind, RotateCw, Link, Info, Copy, Lock, Unlock } from 'lucide-react';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { useClipAnimation } from '../hooks/useClipAnimation';
import { PositionPicker } from './PositionPicker';
import { ScaleSlider } from './ScaleSlider';
import { PresetSelector } from './PresetSelector';
import { EasingSelector } from './EasingSelector';
import { AutoLinkToggle } from './AutoLinkToggle';
import { IconButton } from '@/components/design-system/IconButton';
import { GDriveImage } from '@/components/shared/GDriveImage';
import type { ClipAnimationEditorProps, EmphasisType, ImageTransitionConfig } from '../TimelineEditor.types';
import { EMPHASIS_CONSTRAINTS } from '../config/animationPresets';
import {
  getEntryTransitions,
  getExitTransitions,
  getCounterpart,
  getTransitionDescriptor,
  TRANSITION_DURATION_CONSTRAINTS,
  type ImageTransitionType,
} from '../config/transitionRegistry';

/**
 * ClipAnimationEditor provides a comprehensive UI for configuring
 * how an image animates during playback (Ken-Burns style effects).
 */
export function ClipAnimationEditor({
  clip,
  previousClip,
  onUpdate,
  onClose,
  rightNeighbourClip,
  onLinkChange,
}: ClipAnimationEditorProps) {
  const {
    animation,
    canAutoLink,
    isAutoLinked,
    canMatchPrevious,
    isMatchLocked,
    presets,
    emphasisPresets,
    selectPreset,
    enableAutoLink,
    matchPreviousStart,
    toggleMatchLock,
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
  } = useClipAnimation({ clip, onUpdate, previousClip });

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

  // Handle exit transition type change + counterpart auto-apply
  const handleExitTypeChange = useCallback((type: ImageTransitionType) => {
    if (type === 'none') {
      setExitTransition(null);
      // Auto-remove counterpart on linked neighbor
      if (clip.linkedToClipId && rightNeighbourClip) {
        const neighborAnim = rightNeighbourClip.animation ?? {
          startPosition: { x: 0, y: 0 }, startScale: 1, endPosition: { x: 0, y: 0 }, endScale: 1,
          preset: 'ken-burns' as const, easing: 'ease-in-out' as const,
        };
        onUpdate(clip.linkedToClipId, { ...neighborAnim, entryTransition: undefined });
      }
    } else {
      const descriptor = getTransitionDescriptor(type);
      setExitTransition({
        type,
        duration: animation.exitTransition?.duration ?? descriptor.defaultDuration,
      });
      // Auto-apply counterpart to linked neighbor
      if (clip.linkedToClipId && rightNeighbourClip) {
        const counterpartType = getCounterpart(type);
        const counterpartDescriptor = getTransitionDescriptor(counterpartType);
        const counterpartConfig: ImageTransitionConfig = {
          type: counterpartType,
          duration: animation.exitTransition?.duration ?? descriptor.defaultDuration,
        };
        const neighborAnim = rightNeighbourClip.animation ?? {
          startPosition: { x: 0, y: 0 }, startScale: 1, endPosition: { x: 0, y: 0 }, endScale: 1,
          preset: 'ken-burns' as const, easing: 'ease-in-out' as const,
        };
        onUpdate(clip.linkedToClipId, {
          ...neighborAnim,
          entryTransition: counterpartType !== 'none' ? counterpartConfig : undefined,
        });
      }
    }
  }, [animation.exitTransition, setExitTransition, clip.linkedToClipId, rightNeighbourClip, onUpdate]);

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
    <div
      data-testid="animation-editor"
      className="bg-panel w-80 h-full"
    >
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-border bg-panel">
        <div className="flex items-center gap-2">
          <Sparkles size={18} className="text-accent-violet" />
          <h3 className="text-text-primary font-medium">Animation</h3>
        </div>
        <IconButton
          onClick={onClose}
          size="sm"
          styleMode="outline"
          aria-label="Close animation editor"
        >
          <X size={14} />
        </IconButton>
      </div>

      <div className="p-4 space-y-5">
        {/* Clip Info */}
        <div className="flex items-center gap-3 p-2 bg-surface rounded-md">
          <GDriveImage
            src={clip.thumbnailUrl ?? clip.imageUrl}
            alt={clip.title}
            className="w-12 h-8 object-cover rounded"
          />
          <div className="flex-1 min-w-0">
            <div className="text-text-primary text-sm font-medium truncate">
              {clip.title}
            </div>
            <div className="text-text-muted text-xs">
              {clip.duration.toFixed(1)}s
            </div>
          </div>
        </div>

        {/* Link to Right Neighbour */}
        {onLinkChange && (
          <div>
            <label className="block text-text-secondary text-sm font-medium mb-2">
              <Link size={14} className="inline mr-1.5 -mt-0.5" />
              Link
            </label>
            <div className="flex items-start gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!clip.linkedToClipId}
                  onChange={(e) => {
                    if (e.target.checked && rightNeighbourClip) {
                      onLinkChange(rightNeighbourClip.id);
                    } else {
                      onLinkChange(null);
                    }
                  }}
                  disabled={!rightNeighbourClip}
                  className="w-4 h-4 rounded border-border text-accent-violet focus:ring-accent-violet disabled:opacity-50"
                />
                <span className={`text-sm ${rightNeighbourClip ? 'text-text-primary' : 'text-text-muted'}`}>
                  Link to Right Neighbour
                </span>
              </label>
            </div>
            {rightNeighbourClip ? (
              <div className="text-xs text-text-muted mt-1.5 ml-6">
                → {rightNeighbourClip.title} ({rightNeighbourClip.duration.toFixed(1)}s)
              </div>
            ) : (
              <div className="text-xs text-text-muted mt-1.5 ml-6">
                No right neighbour
              </div>
            )}
          </div>
        )}

        {/* Preset Selector */}
        <div>
          <label className="block text-text-secondary text-sm font-medium mb-2">
            Preset
          </label>
          <PresetSelector
            presets={presets}
            selectedPreset={animation.preset}
            onSelect={selectPreset}
          />
        </div>

        {/* Match Previous / Auto-Link */}
        {canMatchPrevious && (
          <div>
            <label className="block text-text-secondary text-sm font-medium mb-2">
              Match Previous Clip
            </label>
            {/* Auto-Link toggle (only for same image) */}
            {canAutoLink && (
              <div className="mb-2">
                <AutoLinkToggle
                  isLinked={isAutoLinked}
                  onLink={enableAutoLink}
                  previousClipTitle={previousClip?.title}
                />
              </div>
            )}
            {/* Match + Lock controls (for any previous image clip) */}
            <div className="flex items-center gap-2">
              <RichTooltip content="Copy start position & zoom from previous clip's end values" size="compact">
                <button
                  type="button"
                  onClick={matchPreviousStart}
                  disabled={isMatchLocked}
                  className={`
                    flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium
                    transition-all border
                    ${isMatchLocked
                      ? 'bg-surface border-border text-text-muted cursor-not-allowed'
                      : 'bg-accent-violet/10 border-accent-violet/30 text-accent-violet hover:bg-accent-violet/20'
                    }
                  `}
                >
                  <Copy size={14} />
                  Match Start
                </button>
              </RichTooltip>
              <RichTooltip content={isMatchLocked ? 'Unlock start from previous clip' : 'Lock start to previous clip\'s end values'} size="compact">
                <button
                  type="button"
                  onClick={toggleMatchLock}
                  className={`
                    flex items-center justify-center w-9 h-9 rounded-lg
                    transition-all border-2
                    ${isMatchLocked
                      ? 'bg-accent-mint/15 border-accent-mint text-accent-mint'
                      : 'bg-surface border-border text-text-muted hover:bg-highlight-hover hover:border-border'
                    }
                  `}
                  aria-label={isMatchLocked ? 'Unlock match previous' : 'Lock match previous'}
                >
                  {isMatchLocked ? <Lock size={16} /> : <Unlock size={16} />}
                </button>
              </RichTooltip>
            </div>
            {isMatchLocked && (
              <div className="flex items-start gap-1.5 text-xs text-accent-mint mt-1.5">
                <Lock size={11} className="mt-0.5 shrink-0" />
                <span>Start locked to &quot;{previousClip?.title}&quot; end values</span>
              </div>
            )}
            {!canAutoLink && !isMatchLocked && (
              <div className="text-xs text-text-muted mt-1.5">
                ← {previousClip?.title}
              </div>
            )}
          </div>
        )}

        {/* Position Pickers */}
        <div>
          <label className="block text-text-secondary text-sm font-medium mb-2">
            Camera Movement
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-text-muted text-xs mb-1 text-center">Start</div>
              <PositionPicker
                position={animation.startPosition}
                onChange={setStartPosition}
                imageUrl={clip.thumbnailUrl ?? clip.imageUrl}
                disabled={isAutoLinked || isMatchLocked}
              />
            </div>
            <div>
              <div className="text-text-muted text-xs mb-1 text-center">End</div>
              <PositionPicker
                position={animation.endPosition}
                onChange={setEndPosition}
                imageUrl={clip.thumbnailUrl ?? clip.imageUrl}
              />
            </div>
          </div>
        </div>

        {/* Scale Sliders */}
        <div>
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
                disabled={isAutoLinked || isMatchLocked}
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
        <div>
          <label className="block text-text-secondary text-sm font-medium mb-2">
            Easing
          </label>
          <EasingSelector
            value={animation.easing}
            onChange={setEasing}
          />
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
                className="w-full px-2 py-1.5 text-sm rounded-md bg-surface border border-border text-text-primary focus:ring-1 focus:ring-accent-violet focus:border-accent-violet"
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
                    className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-violet"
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
                className="w-full px-2 py-1.5 text-sm rounded-md bg-surface border border-border text-text-primary focus:ring-1 focus:ring-accent-violet focus:border-accent-violet"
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
                    className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-violet"
                  />
                  <span className="text-text-muted text-xs w-10 text-right">
                    {animation.exitTransition.duration.toFixed(1)}s
                  </span>
                </div>
              )}
            </div>

            {/* Counterpart info */}
            {clip.linkedToClipId && (currentExitType !== 'none') && (
              <div className="flex items-start gap-1.5 text-xs text-text-muted">
                <Info size={12} className="mt-0.5 shrink-0" />
                <span>
                  Counterpart &apos;{getTransitionDescriptor(getCounterpart(currentExitType)).label}&apos; applied to linked neighbor
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Emphasis Effects */}
        <div>
          <label className="block text-text-secondary text-sm font-medium mb-2">
            Emphasis Effect
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {/* "None" button */}
            <button
              type="button"
              onClick={() => setEmphasis(null)}
              className={`
                flex flex-col items-center justify-center gap-1.5 px-2 py-2.5 rounded-lg min-h-[68px]
                transition-all text-center border-2
                ${!animation.emphasis
                  ? 'bg-accent-violet/15 border-accent-violet text-accent-violet'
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
                <RichTooltip key={preset.id} content={preset.description} size="compact" triggerClassName="w-full">
                  <button
                    type="button"
                    onClick={() => setEmphasis(preset.id)}
                    className={`
                      w-full flex flex-col items-center justify-center gap-1.5 px-2 py-2.5 rounded-lg min-h-[68px]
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
                  className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-violet"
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
                  className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-accent-violet"
                />
              </div>
            </div>
          )}
        </div>

        {/* Animation Summary */}
        <div className="p-3 bg-surface rounded-md">
          <div className="text-text-muted text-xs font-medium mb-2">Animation Summary</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-text-muted">Position: </span>
              <span className="text-text-primary">
                ({animation.startPosition.x.toFixed(1)}, {animation.startPosition.y.toFixed(1)})
                {' → '}
                ({animation.endPosition.x.toFixed(1)}, {animation.endPosition.y.toFixed(1)})
              </span>
            </div>
            <div>
              <span className="text-text-muted">Scale: </span>
              <span className="text-text-primary">
                {Math.round(animation.startScale * 100)}%
                {' → '}
                {Math.round(animation.endScale * 100)}%
              </span>
            </div>
            <div className="col-span-2">
              <span className="text-text-muted">Entry: </span>
              <span className="text-text-primary">
                {animation.entryTransition
                  ? `${getTransitionDescriptor(animation.entryTransition.type).label} (${animation.entryTransition.duration.toFixed(1)}s)`
                  : 'None'}
              </span>
            </div>
            <div className="col-span-2">
              <span className="text-text-muted">Exit: </span>
              <span className="text-text-primary">
                {animation.exitTransition
                  ? `${getTransitionDescriptor(animation.exitTransition.type).label} (${animation.exitTransition.duration.toFixed(1)}s)`
                  : 'None'}
              </span>
            </div>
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
