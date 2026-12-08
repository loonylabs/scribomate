'use client';

/**
 * TextOverlayClipEditor Component
 *
 * Full-featured editor panel for text overlay clip settings.
 * Uses shared TextStyleControls for Font, Colors, Background, Shadow.
 * Keeps overlay-specific: Text input, Position & Scale, Entry/Exit Transitions, Preview, Summary.
 *
 * @since Text Overlay Feature
 * @updated Watermark Feature — extracted TextStyleControls for DRY reuse
 * @updated Entry/Exit Transition + Background Blur Feature
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X, Type, Move, Eye, Maximize, Sparkles,
} from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { TextStyleControls, SectionHeader } from './TextStyleControls';
import { formatTime } from '../utils/timeUtils';
import type { TextOverlayClipEditorProps, TextOverlaySettings } from '../TimelineEditor.types';
import type { TransitionType } from '../config/transitionRegistry';
import {
  getEntryTransitions,
  getExitTransitions,
  getTransitionDescriptor,
  TRANSITION_DURATION_CONSTRAINTS,
} from '../config/transitionRegistry';

// ============================================================================
// Component
// ============================================================================

export function TextOverlayClipEditor({
  clip,
  settings,
  onUpdate,
  onClose,
}: TextOverlayClipEditorProps) {
  const [local, setLocal] = useState<TextOverlaySettings>(settings);

  // Sync local state when external settings change
  useEffect(() => {
    setLocal(settings);
  }, [settings]);

  // Push updates to parent
  const update = useCallback(
    (updates: Partial<TextOverlaySettings>) => {
      const newSettings = { ...local, ...updates };
      setLocal(newSettings);
      onUpdate(newSettings);
    },
    [local, onUpdate]
  );

  const entryTransitions = useMemo(() => getEntryTransitions(), []);
  const exitTransitions = useMemo(() => getExitTransitions(), []);

  const currentEntryType: TransitionType = (local.entryTransition?.type as TransitionType) ?? 'none';
  const currentExitType: TransitionType = (local.exitTransition?.type as TransitionType) ?? 'none';

  // Handle entry transition type change
  const handleEntryTypeChange = useCallback((type: TransitionType) => {
    if (type === 'none') {
      update({ entryTransition: undefined });
    } else {
      const descriptor = getTransitionDescriptor(type);
      update({
        entryTransition: {
          type,
          duration: local.entryTransition?.duration ?? descriptor.defaultDuration,
        },
      });
    }
  }, [local.entryTransition, update]);

  // Handle exit transition type change
  const handleExitTypeChange = useCallback((type: TransitionType) => {
    if (type === 'none') {
      update({ exitTransition: undefined });
    } else {
      const descriptor = getTransitionDescriptor(type);
      update({
        exitTransition: {
          type,
          duration: local.exitTransition?.duration ?? descriptor.defaultDuration,
        },
      });
    }
  }, [local.exitTransition, update]);

  // Handle entry transition duration change
  const handleEntryDurationChange = useCallback((duration: number) => {
    if (!local.entryTransition) return;
    update({ entryTransition: { ...local.entryTransition, duration } });
  }, [local.entryTransition, update]);

  // Handle exit transition duration change
  const handleExitDurationChange = useCallback((duration: number) => {
    if (!local.exitTransition) return;
    update({ exitTransition: { ...local.exitTransition, duration } });
  }, [local.exitTransition, update]);

  return (
    <div data-testid="text-overlay-clip-editor" className="bg-panel w-80 h-full">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-border bg-panel">
        <div className="flex items-center gap-2">
          <Type size={18} className="text-cyan-400" />
          <h3 className="text-text-primary font-medium">Text Overlay</h3>
        </div>
        <IconButton onClick={onClose} size="sm" styleMode="outline" aria-label="Close text overlay editor">
          <X size={14} />
        </IconButton>
      </div>

      <div className="p-4 space-y-5 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 60px)' }}>

        {/* ================================================================
            TEXT CONTENT
            ================================================================ */}
        <div>
          <SectionHeader icon={<Type size={14} />} label="Text" />
          <textarea
            value={local.text}
            onChange={(e) => update({ text: e.target.value })}
            rows={3}
            className="w-full px-3 py-2 rounded-md border border-border bg-surface text-text-primary text-sm resize-y focus:outline-none focus:ring-2 focus:ring-cyan-500"
            placeholder="Enter text..."
          />
        </div>

        {/* ================================================================
            SHARED TEXT STYLE CONTROLS (Font, Colors, Background, Shadow)
            ================================================================ */}
        <TextStyleControls settings={local} onUpdate={update} />

        {/* ================================================================
            POSITION & SCALE
            ================================================================ */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <SectionHeader icon={<Move size={14} />} label="Position" />
            <button
              onClick={() => update({ positionX: 0.5, positionY: 0.5 })}
              className="text-xs text-text-muted hover:text-text-primary transition-colors"
            >
              Center
            </button>
          </div>

          {/* X Position */}
          <div className="flex items-center gap-3 mb-1">
            <span className="text-text-muted text-xs w-4">X</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={local.positionX}
              onChange={(e) => update({ positionX: parseFloat(e.target.value) })}
              className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
            />
            <span className="text-text-muted text-xs w-10 text-right">{Math.round(local.positionX * 100)}%</span>
          </div>

          {/* Y Position */}
          <div className="flex items-center gap-3 mb-3">
            <span className="text-text-muted text-xs w-4">Y</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={local.positionY}
              onChange={(e) => update({ positionY: parseFloat(e.target.value) })}
              className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
            />
            <span className="text-text-muted text-xs w-10 text-right">{Math.round(local.positionY * 100)}%</span>
          </div>

          {/* Scale */}
          <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mb-2">
            <Maximize size={14} />
            Scale
          </label>
          <div className="flex items-center gap-3 mb-1">
            <div className="flex gap-1">
              {[0.5, 1.0, 1.5, 2.0].map((s) => (
                <button
                  key={s}
                  onClick={() => update({ scale: s })}
                  className={`px-2 py-1 text-xs rounded-md transition-colors ${
                    local.scale === s ? 'bg-cyan-500 text-white' : 'bg-surface text-text-primary hover:bg-highlight-hover'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>
          <input
            type="range"
            min={0.1}
            max={3}
            step={0.05}
            value={local.scale}
            onChange={(e) => update({ scale: parseFloat(e.target.value) })}
            className="w-full h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
          />

          {/* Opacity */}
          <label className="flex items-center gap-2 text-text-secondary text-sm font-medium mt-3 mb-2">
            <Eye size={14} />
            Opacity
          </label>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={local.opacity}
              onChange={(e) => update({ opacity: parseFloat(e.target.value) })}
              className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
            />
            <span className="text-text-muted text-xs w-10 text-right">{Math.round(local.opacity * 100)}%</span>
          </div>
        </div>

        {/* ================================================================
            ENTRY / EXIT TRANSITIONS
            ================================================================ */}
        <div>
          <SectionHeader icon={<Sparkles size={14} />} label="Transitions" />
          <div className="space-y-3">
            {/* Entry Transition */}
            <div>
              <label className="text-text-muted text-xs block mb-1">Entry</label>
              <select
                value={currentEntryType}
                onChange={(e) => handleEntryTypeChange(e.target.value as TransitionType)}
                className="w-full px-2 py-1.5 text-sm rounded-md bg-surface border border-border text-text-primary focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500"
              >
                {entryTransitions.map((d) => (
                  <option key={d.type} value={d.type}>{d.label}</option>
                ))}
              </select>
              {currentEntryType !== 'none' && local.entryTransition && (
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="text-text-muted text-xs">Duration</span>
                  <input
                    type="range"
                    min={TRANSITION_DURATION_CONSTRAINTS.min}
                    max={TRANSITION_DURATION_CONSTRAINTS.max}
                    step={TRANSITION_DURATION_CONSTRAINTS.step}
                    value={local.entryTransition.duration}
                    onChange={(e) => handleEntryDurationChange(parseFloat(e.target.value))}
                    className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
                  />
                  <span className="text-text-muted text-xs w-10 text-right">
                    {local.entryTransition.duration.toFixed(1)}s
                  </span>
                </div>
              )}
            </div>

            {/* Exit Transition */}
            <div>
              <label className="text-text-muted text-xs block mb-1">Exit</label>
              <select
                value={currentExitType}
                onChange={(e) => handleExitTypeChange(e.target.value as TransitionType)}
                className="w-full px-2 py-1.5 text-sm rounded-md bg-surface border border-border text-text-primary focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500"
              >
                {exitTransitions.map((d) => (
                  <option key={d.type} value={d.type}>{d.label}</option>
                ))}
              </select>
              {currentExitType !== 'none' && local.exitTransition && (
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="text-text-muted text-xs">Duration</span>
                  <input
                    type="range"
                    min={TRANSITION_DURATION_CONSTRAINTS.min}
                    max={TRANSITION_DURATION_CONSTRAINTS.max}
                    step={TRANSITION_DURATION_CONSTRAINTS.step}
                    value={local.exitTransition.duration}
                    onChange={(e) => handleExitDurationChange(parseFloat(e.target.value))}
                    className="flex-1 h-1.5 bg-surface rounded-full appearance-none cursor-pointer accent-cyan-500"
                  />
                  <span className="text-text-muted text-xs w-10 text-right">
                    {local.exitTransition.duration.toFixed(1)}s
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ================================================================
            LIVE PREVIEW
            ================================================================ */}
        <div>
          <label className="text-text-secondary text-sm font-medium mb-2 block">Preview</label>
          <div
            className="relative w-full rounded-md overflow-hidden border border-border"
            style={{ aspectRatio: '16/9', backgroundColor: '#1a1a1a' }}
          >
            <div
              style={{
                position: 'absolute',
                left: `${local.positionX * 100}%`,
                top: `${local.positionY * 100}%`,
                transform: `translate(-50%, -50%) scale(${Math.min(local.scale, 1.5)})`,
                opacity: local.opacity,
                fontFamily: local.fontFamily,
                fontSize: `${Math.min(local.fontSize * 0.3, 24)}px`,
                fontWeight: local.fontWeight,
                fontStyle: local.fontStyle,
                textAlign: local.textAlign,
                lineHeight: local.lineHeight,
                letterSpacing: `${local.letterSpacing * 0.3}px`,
                color: local.textColor,
                backgroundColor: local.backgroundEnabled ? local.backgroundColor + 'B3' : 'transparent',
                padding: local.backgroundEnabled ? `${local.backgroundPadding * 0.3}px` : undefined,
                borderRadius: local.backgroundEnabled ? `${local.backgroundBorderRadius * 0.3}px` : undefined,
                textShadow: local.textShadowEnabled
                  ? `${local.textShadowOffsetX}px ${local.textShadowOffsetY}px ${local.textShadowBlur}px ${local.textShadowColor}`
                  : 'none',
                maxWidth: '90%',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {local.text || 'Preview'}
            </div>
          </div>
        </div>

        {/* ================================================================
            SUMMARY
            ================================================================ */}
        <div className="p-3 bg-surface rounded-md">
          <div className="text-text-muted text-xs font-medium mb-2">Summary</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-text-muted">Font: </span>
              <span className="text-text-primary">{local.fontFamily}</span>
            </div>
            <div>
              <span className="text-text-muted">Size: </span>
              <span className="text-text-primary">{local.fontSize}px</span>
            </div>
            <div>
              <span className="text-text-muted">Position: </span>
              <span className="text-text-primary">
                {Math.round(local.positionX * 100)}%, {Math.round(local.positionY * 100)}%
              </span>
            </div>
            {local.entryTransition && (
              <div className="col-span-2">
                <span className="text-text-muted">Entry: </span>
                <span className="text-text-primary">
                  {getTransitionDescriptor(local.entryTransition.type as TransitionType).label} ({local.entryTransition.duration.toFixed(1)}s)
                </span>
              </div>
            )}
            {local.exitTransition && (
              <div className="col-span-2">
                <span className="text-text-muted">Exit: </span>
                <span className="text-text-primary">
                  {getTransitionDescriptor(local.exitTransition.type as TransitionType).label} ({local.exitTransition.duration.toFixed(1)}s)
                </span>
              </div>
            )}
            <div>
              <span className="text-text-muted">Duration: </span>
              <span className="text-text-primary">{formatTime(clip.duration)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
