'use client';

/**
 * SegmentSpeedControl Component
 *
 * Dropdown control for adjusting audio segment playback speed.
 * Uses Portal rendering to avoid z-index issues with parent containers.
 *
 * Story 3: TTS Track
 * Updated Story 5: Portal rendering for z-index fix
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { SegmentSpeedControlProps } from '../TimelineEditor.types';

/** Available speed options */
const SPEED_OPTIONS = [
  { value: 0.5, label: '0.5x' },
  { value: 0.75, label: '0.75x' },
  { value: 1.0, label: '1.0x' },
  { value: 1.25, label: '1.25x' },
  { value: 1.5, label: '1.5x' },
  { value: 1.75, label: '1.75x' },
  { value: 2.0, label: '2.0x' },
];

/**
 * Speed control dropdown for audio segments.
 *
 * Features:
 * - Click to open dropdown (rendered via Portal)
 * - Keyboard navigation
 * - Click outside to close
 * - Visual indicator for non-default speed
 * - Positioned relative to button, always visible above other elements
 *
 * @example
 * ```tsx
 * <SegmentSpeedControl
 *   currentSpeed={1.5}
 *   onSpeedChange={(speed) => setSpeed(speed)}
 * />
 * ```
 */
export function SegmentSpeedControl({
  currentSpeed,
  onSpeedChange,
}: SegmentSpeedControlProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isClient, setIsClient] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });

  // SSR safety
  useEffect(() => {
    setIsClient(true);
  }, []);

  // Calculate dropdown position when opening
  const updatePosition = useCallback(() => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setDropdownPosition({
        top: rect.top - 4, // 4px gap above button
        left: rect.left,
      });
    }
  }, []);

  // Update position when opening and on scroll/resize
  useEffect(() => {
    if (!isOpen) return;

    updatePosition();

    const handleScroll = () => updatePosition();
    const handleResize = () => updatePosition();

    // Listen on capture phase to catch scroll events on any parent
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen, updatePosition]);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(target)
      ) {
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

  const handleSelect = (value: number) => {
    onSpeedChange(value);
    setIsOpen(false);
  };

  const isModified = currentSpeed !== 1.0;

  // Dropdown rendered via Portal for proper z-index stacking
  const dropdown = isOpen && isClient ? createPortal(
    <div
      ref={dropdownRef}
      className="fixed bg-panel border border-border rounded-md shadow-xl py-1 min-w-[60px]"
      style={{
        top: dropdownPosition.top,
        left: dropdownPosition.left,
        transform: 'translateY(-100%)', // Position above the button
        zIndex: 99999, // Ensure it's above the modal
      }}
      role="listbox"
      aria-label="Playback speed"
      data-speed-control-dropdown
    >
      {SPEED_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="option"
          aria-selected={option.value === currentSpeed}
          onClick={(e) => {
            e.stopPropagation();
            handleSelect(option.value);
          }}
          className={`
            w-full px-2 py-1 text-xs text-left transition-colors
            ${option.value === currentSpeed
              ? 'bg-accent-violet/20 text-accent-violet'
              : 'text-text-secondary hover:bg-highlight-hover'
            }
          `}
        >
          {option.label}
        </button>
      ))}
    </div>,
    document.body
  ) : null;

  return (
    <div className="relative" data-speed-control>
      {/* Speed badge/button */}
      <RichTooltip content="Change playback speed" size="compact">
        <button
          ref={buttonRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(!isOpen);
          }}
          className={`
            px-1.5 py-0.5 rounded text-xs font-medium transition-colors
            ${isModified
              ? 'bg-accent-mint text-white'
              : 'bg-surface/80 text-text-secondary hover:bg-surface'
            }
          `}
        >
          {currentSpeed.toFixed(currentSpeed % 1 === 0 ? 0 : 2)}x
        </button>
      </RichTooltip>

      {/* Dropdown rendered via Portal */}
      {dropdown}
    </div>
  );
}
