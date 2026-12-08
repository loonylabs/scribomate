/**
 * useCaretOverlap - Detects if the text cursor overlaps with specified zones
 *
 * Uses a "mirror div" technique to calculate the pixel position of the caret
 * in a textarea, then checks if it overlaps with exclusion zones (e.g., floating elements).
 *
 * The mirror div replicates the textarea's styling exactly and renders the text
 * up to the cursor position with a marker span, allowing precise position measurement.
 *
 * Supports multiple zones with a single mirror div for optimal performance.
 */
'use client';

import { useState, useEffect, useCallback, useRef, RefObject } from 'react';

/**
 * Zone position - where the zone is anchored in the textarea
 */
export type ZonePosition = 'top-right' | 'bottom-right' | 'top-left' | 'bottom-left';

/**
 * Configuration for a single exclusion zone
 */
export interface CaretZoneConfig {
  /** Unique identifier for this zone */
  id: string;
  /** Position anchor for the zone */
  position: ZonePosition;
  /** Width of the exclusion zone (pixels) */
  width: number;
  /** Height of the exclusion zone (pixels) */
  height: number;
  /** Horizontal offset from the edge (pixels, default: 12) */
  offsetX?: number;
  /** Vertical offset from the edge (pixels, default: 12) */
  offsetY?: number;
}

/**
 * Options for the useCaretOverlap hook
 */
export interface CaretOverlapOptions {
  /** Reference to the textarea element */
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** Current text value */
  value: string;
  /** Array of zone configurations to check */
  zones: CaretZoneConfig[];
  /** Debounce delay in ms (default: 16 for ~60fps) */
  debounceMs?: number;
}

/**
 * Result for a single zone
 */
export interface ZoneOverlapState {
  /** Whether the caret is currently in this zone */
  isCaretInZone: boolean;
}

/**
 * Result from the useCaretOverlap hook
 */
export interface CaretOverlapResult {
  /** Map of zone ID to overlap state */
  zones: Record<string, ZoneOverlapState>;
  /** Current caret position (character index) */
  caretPosition: number;
  /** Calculated pixel coordinates of caret (for debugging) */
  caretCoords: { x: number; y: number } | null;
}

// CSS properties to copy from textarea to mirror div for accurate measurement
const MIRROR_STYLE_PROPERTIES = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'letterSpacing',
  'lineHeight',
  'textTransform',
  'wordSpacing',
  'textIndent',
  'whiteSpace',
  'wordWrap',
  'wordBreak',
  'overflowWrap',
  'padding',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'border',
  'borderWidth',
  'boxSizing',
] as const;

/**
 * Creates a mirror div element for caret position measurement
 */
function createMirrorDiv(): HTMLDivElement {
  const mirror = document.createElement('div');
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.pointerEvents = 'none';
  mirror.style.top = '-9999px';
  mirror.style.left = '-9999px';
  mirror.style.overflow = 'hidden';
  return mirror;
}

/**
 * Copies relevant styles from textarea to mirror div
 */
function copyStyles(textarea: HTMLTextAreaElement, mirror: HTMLDivElement): void {
  const computed = window.getComputedStyle(textarea);

  // Copy all relevant properties using setProperty for type safety
  for (const prop of MIRROR_STYLE_PROPERTIES) {
    const cssPropertyName = prop.replace(/([A-Z])/g, '-$1').toLowerCase();
    mirror.style.setProperty(cssPropertyName, computed.getPropertyValue(cssPropertyName));
  }

  // Set width to match textarea exactly
  mirror.style.width = `${textarea.clientWidth}px`;

  // Enable wrapping like textarea
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.overflowWrap = 'break-word';
}

/**
 * Checks if caret coordinates are within a zone
 */
function isCaretInZone(
  caretX: number,
  caretY: number,
  textareaWidth: number,
  textareaHeight: number,
  zone: CaretZoneConfig
): boolean {
  const offsetX = zone.offsetX ?? 12;
  const offsetY = zone.offsetY ?? 12;

  let zoneLeft: number;
  let zoneRight: number;
  let zoneTop: number;
  let zoneBottom: number;

  switch (zone.position) {
    case 'top-right':
      zoneLeft = textareaWidth - offsetX - zone.width;
      zoneRight = textareaWidth - offsetX;
      zoneTop = offsetY;
      zoneBottom = offsetY + zone.height;
      break;
    case 'bottom-right':
      zoneLeft = textareaWidth - offsetX - zone.width;
      zoneRight = textareaWidth - offsetX;
      zoneTop = textareaHeight - offsetY - zone.height;
      zoneBottom = textareaHeight - offsetY;
      break;
    case 'top-left':
      zoneLeft = offsetX;
      zoneRight = offsetX + zone.width;
      zoneTop = offsetY;
      zoneBottom = offsetY + zone.height;
      break;
    case 'bottom-left':
      zoneLeft = offsetX;
      zoneRight = offsetX + zone.width;
      zoneTop = textareaHeight - offsetY - zone.height;
      zoneBottom = textareaHeight - offsetY;
      break;
  }

  return caretX >= zoneLeft && caretX <= zoneRight && caretY >= zoneTop && caretY <= zoneBottom;
}

/**
 * Hook to detect if the text caret overlaps with specified exclusion zones
 *
 * @example
 * ```tsx
 * const { zones } = useCaretOverlap({
 *   textareaRef,
 *   value,
 *   zones: [
 *     { id: 'badge', position: 'top-right', width: 120, height: 32 },
 *     { id: 'button', position: 'bottom-right', width: 160, height: 44 },
 *   ],
 * });
 *
 * const badgeOpacity = zones.badge?.isCaretInZone ? 0.2 : 1;
 * const buttonOpacity = zones.button?.isCaretInZone ? 0.2 : 1;
 * ```
 */
export function useCaretOverlap({
  textareaRef,
  value,
  zones: zoneConfigs,
  debounceMs = 16,
}: CaretOverlapOptions): CaretOverlapResult {
  // Initialize zone states
  const initialZoneStates = zoneConfigs.reduce(
    (acc, zone) => {
      acc[zone.id] = { isCaretInZone: false };
      return acc;
    },
    {} as Record<string, ZoneOverlapState>
  );

  const [zoneStates, setZoneStates] = useState<Record<string, ZoneOverlapState>>(initialZoneStates);
  const [caretPosition, setCaretPosition] = useState(0);
  const [caretCoords, setCaretCoords] = useState<{ x: number; y: number } | null>(null);

  // Reusable mirror div reference
  const mirrorRef = useRef<HTMLDivElement | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Store zone configs in ref to avoid re-creating effect
  const zoneConfigsRef = useRef(zoneConfigs);
  zoneConfigsRef.current = zoneConfigs;

  /**
   * Calculate caret position and check all zone overlaps
   */
  const calculateCaretOverlap = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const cursorPos = textarea.selectionStart ?? 0;
    setCaretPosition(cursorPos);

    // Create mirror div if not exists
    if (!mirrorRef.current) {
      mirrorRef.current = createMirrorDiv();
      document.body.appendChild(mirrorRef.current);
    }

    const mirror = mirrorRef.current;

    // Copy current styles (may change on resize)
    copyStyles(textarea, mirror);

    // Render text up to cursor with a marker span
    const textBeforeCursor = value.substring(0, cursorPos);
    const textAfterCursor = value.substring(cursorPos);

    // Use innerHTML to properly handle whitespace and newlines
    // The marker span will be at the cursor position
    mirror.innerHTML = '';

    const beforeSpan = document.createElement('span');
    beforeSpan.textContent = textBeforeCursor;
    mirror.appendChild(beforeSpan);

    const markerSpan = document.createElement('span');
    markerSpan.id = 'caret-marker';
    markerSpan.textContent = '|'; // Marker character
    mirror.appendChild(markerSpan);

    const afterSpan = document.createElement('span');
    afterSpan.textContent = textAfterCursor;
    mirror.appendChild(afterSpan);

    // Get marker position relative to mirror
    const markerRect = markerSpan.getBoundingClientRect();
    const mirrorRect = mirror.getBoundingClientRect();

    // Calculate caret position relative to textarea's content area
    const caretX = markerRect.left - mirrorRect.left;
    const caretY = markerRect.top - mirrorRect.top - textarea.scrollTop;

    setCaretCoords({ x: caretX, y: caretY });

    // Get textarea dimensions
    const textareaWidth = textarea.clientWidth;
    const textareaHeight = textarea.clientHeight;

    // Check all zones
    const newZoneStates: Record<string, ZoneOverlapState> = {};
    for (const zone of zoneConfigsRef.current) {
      newZoneStates[zone.id] = {
        isCaretInZone: isCaretInZone(caretX, caretY, textareaWidth, textareaHeight, zone),
      };
    }

    setZoneStates(newZoneStates);
  }, [textareaRef, value]);

  /**
   * Debounced calculation to avoid excessive recalculations
   */
  const debouncedCalculate = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(calculateCaretOverlap, debounceMs);
  }, [calculateCaretOverlap, debounceMs]);

  /**
   * Set up event listeners for cursor position changes
   */
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    // Events that can change cursor position
    const handleSelectionChange = () => debouncedCalculate();
    const handleInput = () => debouncedCalculate();
    const handleClick = () => debouncedCalculate();
    const handleKeyUp = () => debouncedCalculate();

    // Add listeners
    textarea.addEventListener('select', handleSelectionChange);
    textarea.addEventListener('input', handleInput);
    textarea.addEventListener('click', handleClick);
    textarea.addEventListener('keyup', handleKeyUp);

    // Also listen to document selectionchange for more comprehensive coverage
    const handleDocumentSelection = () => {
      if (document.activeElement === textarea) {
        debouncedCalculate();
      }
    };
    document.addEventListener('selectionchange', handleDocumentSelection);

    // Initial calculation
    debouncedCalculate();

    // Cleanup
    return () => {
      textarea.removeEventListener('select', handleSelectionChange);
      textarea.removeEventListener('input', handleInput);
      textarea.removeEventListener('click', handleClick);
      textarea.removeEventListener('keyup', handleKeyUp);
      document.removeEventListener('selectionchange', handleDocumentSelection);

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [textareaRef, debouncedCalculate]);

  /**
   * Recalculate when value changes (from parent)
   */
  useEffect(() => {
    debouncedCalculate();
  }, [value, debouncedCalculate]);

  /**
   * Cleanup mirror div on unmount
   */
  useEffect(() => {
    return () => {
      if (mirrorRef.current && mirrorRef.current.parentNode === document.body) {
        document.body.removeChild(mirrorRef.current);
      }
      mirrorRef.current = null;
    };
  }, []);

  return {
    zones: zoneStates,
    caretPosition,
    caretCoords,
  };
}

/**
 * Legacy single-zone hook for backward compatibility
 *
 * @deprecated Use useCaretOverlap with zones array instead
 */
export interface LegacyCaretOverlapOptions {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  zoneWidth: number;
  zoneHeight: number;
  zoneOffsetRight?: number;
  zoneOffsetBottom?: number;
  debounceMs?: number;
}

export interface LegacyCaretOverlapResult {
  isCaretInZone: boolean;
  caretPosition: number;
  caretCoords: { x: number; y: number } | null;
}

/**
 * Legacy hook wrapper for single bottom-right zone
 * @deprecated Use useCaretOverlap with zones array instead
 */
export function useSingleZoneCaretOverlap({
  textareaRef,
  value,
  zoneWidth,
  zoneHeight,
  zoneOffsetRight = 12,
  zoneOffsetBottom = 12,
  debounceMs = 16,
}: LegacyCaretOverlapOptions): LegacyCaretOverlapResult {
  const result = useCaretOverlap({
    textareaRef,
    value,
    zones: [
      {
        id: 'default',
        position: 'bottom-right',
        width: zoneWidth,
        height: zoneHeight,
        offsetX: zoneOffsetRight,
        offsetY: zoneOffsetBottom,
      },
    ],
    debounceMs,
  });

  return {
    isCaretInZone: result.zones.default?.isCaretInZone ?? false,
    caretPosition: result.caretPosition,
    caretCoords: result.caretCoords,
  };
}

export default useCaretOverlap;
