'use client';

/**
 * PresetSelector Component
 *
 * Dropdown selector for animation presets.
 * Shows preset name, description, and preview icon.
 *
 * Story 4: Animation System
 */

import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import type { PresetSelectorProps, AnimationPreset } from '../TimelineEditor.types';

/**
 * Icon representations for presets.
 */
const PRESET_ICONS: Record<AnimationPreset | 'custom', string> = {
  'ken-burns': '◐',
  'static': '○',
  'zoom-in': '⊕',
  'zoom-out': '⊖',
  'pan-left': '←',
  'pan-right': '→',
  'pan-up': '↑',
  'pan-down': '↓',
  'zoom-in-pan-right': '↗',
  'zoom-out-pan-left': '↙',
  'custom': '✎',
};

/**
 * PresetSelector allows selection from predefined animation presets.
 * Displays as a dropdown with icons and descriptions.
 */
export function PresetSelector({
  presets,
  selectedPreset,
  onSelect,
}: PresetSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  // Get selected preset info
  const selectedInfo = selectedPreset === 'custom'
    ? { label: 'Custom', description: 'Manually configured' }
    : presets.find((p) => p.id === selectedPreset) ?? { label: 'Unknown', description: '' };

  const handleSelect = (presetId: AnimationPreset) => {
    onSelect(presetId);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`
          w-full flex items-center justify-between gap-2 px-3 py-2
          bg-surface border border-border rounded-md
          text-text-primary text-sm font-medium
          hover:bg-highlight-hover transition-colors
          ${isOpen ? 'ring-2 ring-accent-violet' : ''}
        `}
      >
        <div className="flex items-center gap-2">
          <span className="text-lg">
            {PRESET_ICONS[selectedPreset as AnimationPreset | 'custom'] ?? '?'}
          </span>
          <span>{selectedInfo.label}</span>
        </div>
        <ChevronDown
          size={16}
          className={`text-text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute z-50 w-full mt-1 py-1 bg-panel border border-border rounded-md shadow-lg max-h-64 overflow-y-auto">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelect(preset.id)}
              className={`
                w-full flex items-center gap-3 px-3 py-2 text-left
                hover:bg-highlight-hover transition-colors
                ${selectedPreset === preset.id ? 'bg-accent-violet/10' : ''}
              `}
            >
              {/* Icon */}
              <span className="text-lg w-6 text-center">
                {PRESET_ICONS[preset.id]}
              </span>

              {/* Label & Description */}
              <div className="flex-1 min-w-0">
                <div className="text-text-primary text-sm font-medium">
                  {preset.label}
                </div>
                <div className="text-text-muted text-xs truncate">
                  {preset.description}
                </div>
              </div>

              {/* Checkmark if selected */}
              {selectedPreset === preset.id && (
                <Check size={16} className="text-accent-violet flex-shrink-0" />
              )}
            </button>
          ))}

          {/* Custom option */}
          {selectedPreset === 'custom' && (
            <div className="px-3 py-2 border-t border-border mt-1">
              <div className="flex items-center gap-3">
                <span className="text-lg w-6 text-center">{PRESET_ICONS.custom}</span>
                <div className="flex-1">
                  <div className="text-text-primary text-sm font-medium">Custom</div>
                  <div className="text-text-muted text-xs">Manually configured values</div>
                </div>
                <Check size={16} className="text-accent-violet" />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
