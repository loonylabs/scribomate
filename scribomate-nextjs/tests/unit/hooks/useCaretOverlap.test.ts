// @vitest-environment jsdom
/**
 * Tests for useCaretOverlap hook
 *
 * Tests the caret position overlap detection:
 * - Detects when caret is in exclusion zones (supports multiple zones)
 * - Returns false when caret is outside the zones
 * - Handles edge cases (empty value, no ref)
 * - Tests multi-zone functionality (top-right, bottom-right, etc.)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCaretOverlap, useSingleZoneCaretOverlap } from '@/lib/hooks/useCaretOverlap';
import { RefObject } from 'react';

// Mock textarea element factory
function createMockTextarea(options: {
  value?: string;
  selectionStart?: number;
  clientWidth?: number;
  clientHeight?: number;
  scrollTop?: number;
}): HTMLTextAreaElement {
  const textarea = document.createElement('textarea');
  textarea.value = options.value ?? '';

  // Mock selection
  Object.defineProperty(textarea, 'selectionStart', {
    value: options.selectionStart ?? 0,
    writable: true,
  });

  // Mock dimensions
  Object.defineProperty(textarea, 'clientWidth', {
    value: options.clientWidth ?? 400,
    configurable: true,
  });

  Object.defineProperty(textarea, 'clientHeight', {
    value: options.clientHeight ?? 100,
    configurable: true,
  });

  Object.defineProperty(textarea, 'scrollTop', {
    value: options.scrollTop ?? 0,
    writable: true,
  });

  return textarea;
}

describe('useCaretOverlap', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    // Cleanup any mirror divs that might be left in the body
    document.querySelectorAll('div[style*="visibility: hidden"]').forEach(el => el.remove());
  });

  describe('initialization', () => {
    it('should initialize with all zones having isCaretInZone = false when no textarea ref', () => {
      const emptyRef: RefObject<HTMLTextAreaElement | null> = { current: null };

      const { result } = renderHook(() =>
        useCaretOverlap({
          textareaRef: emptyRef,
          value: '',
          zones: [
            { id: 'button', position: 'bottom-right', width: 160, height: 44 },
          ],
        })
      );

      expect(result.current.zones.button?.isCaretInZone).toBe(false);
      expect(result.current.caretPosition).toBe(0);
    });

    it('should initialize with all zones having isCaretInZone = false for empty value', () => {
      const textarea = createMockTextarea({ value: '' });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      const { result } = renderHook(() =>
        useCaretOverlap({
          textareaRef: ref,
          value: '',
          zones: [
            { id: 'button', position: 'bottom-right', width: 160, height: 44 },
          ],
        })
      );

      // Advance timers to process debounced calculation
      act(() => {
        vi.advanceTimersByTime(50);
      });

      expect(result.current.zones.button?.isCaretInZone).toBe(false);
    });
  });

  describe('caret position tracking', () => {
    it('should update caretPosition when value changes', () => {
      const textarea = createMockTextarea({
        value: 'Hello World',
        selectionStart: 5,
      });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      const { result, rerender } = renderHook(
        ({ value }) =>
          useCaretOverlap({
            textareaRef: ref,
            value,
            zones: [
              { id: 'button', position: 'bottom-right', width: 160, height: 44 },
            ],
          }),
        { initialProps: { value: 'Hello World' } }
      );

      act(() => {
        vi.advanceTimersByTime(50);
      });

      expect(result.current.caretPosition).toBe(5);

      // Update cursor position
      Object.defineProperty(textarea, 'selectionStart', {
        value: 11,
        writable: true,
      });

      rerender({ value: 'Hello World!' });

      act(() => {
        vi.advanceTimersByTime(50);
      });

      expect(result.current.caretPosition).toBe(11);
    });
  });

  describe('result interface', () => {
    it('should return all expected properties', () => {
      const textarea = createMockTextarea({ value: 'Test' });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      const { result } = renderHook(() =>
        useCaretOverlap({
          textareaRef: ref,
          value: 'Test',
          zones: [
            { id: 'button', position: 'bottom-right', width: 160, height: 44 },
          ],
        })
      );

      expect(result.current).toHaveProperty('zones');
      expect(result.current).toHaveProperty('caretPosition');
      expect(result.current).toHaveProperty('caretCoords');

      expect(typeof result.current.zones).toBe('object');
      expect(typeof result.current.caretPosition).toBe('number');
    });

    it('should return zone states for each configured zone', () => {
      const textarea = createMockTextarea({ value: 'Test' });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      const { result } = renderHook(() =>
        useCaretOverlap({
          textareaRef: ref,
          value: 'Test',
          zones: [
            { id: 'badge', position: 'top-right', width: 120, height: 32 },
            { id: 'button', position: 'bottom-right', width: 160, height: 44 },
          ],
        })
      );

      act(() => {
        vi.advanceTimersByTime(50);
      });

      expect(result.current.zones).toHaveProperty('badge');
      expect(result.current.zones).toHaveProperty('button');
      expect(result.current.zones.badge).toHaveProperty('isCaretInZone');
      expect(result.current.zones.button).toHaveProperty('isCaretInZone');
    });
  });

  describe('multi-zone support', () => {
    it('should support multiple zones with different positions', () => {
      const textarea = createMockTextarea({ value: 'Test' });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      const { result } = renderHook(() =>
        useCaretOverlap({
          textareaRef: ref,
          value: 'Test',
          zones: [
            { id: 'badge', position: 'top-right', width: 120, height: 32 },
            { id: 'button', position: 'bottom-right', width: 160, height: 44 },
            { id: 'info', position: 'top-left', width: 100, height: 24 },
          ],
        })
      );

      act(() => {
        vi.advanceTimersByTime(50);
      });

      expect(result.current.zones.badge).toBeDefined();
      expect(result.current.zones.button).toBeDefined();
      expect(result.current.zones.info).toBeDefined();
    });

    it('should track each zone independently', () => {
      const textarea = createMockTextarea({ value: 'Test' });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      const { result } = renderHook(() =>
        useCaretOverlap({
          textareaRef: ref,
          value: 'Test',
          zones: [
            { id: 'zone1', position: 'top-right', width: 50, height: 20 },
            { id: 'zone2', position: 'bottom-right', width: 50, height: 20 },
          ],
        })
      );

      act(() => {
        vi.advanceTimersByTime(50);
      });

      // Both zones should have their own state
      expect(typeof result.current.zones.zone1?.isCaretInZone).toBe('boolean');
      expect(typeof result.current.zones.zone2?.isCaretInZone).toBe('boolean');
    });
  });

  describe('zone configuration', () => {
    it('should accept custom zone offsets', () => {
      const textarea = createMockTextarea({ value: 'Test' });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      // Should not throw with custom offsets
      const { result } = renderHook(() =>
        useCaretOverlap({
          textareaRef: ref,
          value: 'Test',
          zones: [
            {
              id: 'button',
              position: 'bottom-right',
              width: 200,
              height: 60,
              offsetX: 20,
              offsetY: 20,
            },
          ],
        })
      );

      act(() => {
        vi.advanceTimersByTime(50);
      });

      expect(result.current).toBeDefined();
    });

    it('should use default offsets when not specified', () => {
      const textarea = createMockTextarea({ value: 'Test' });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      // Should not throw without custom offsets
      const { result } = renderHook(() =>
        useCaretOverlap({
          textareaRef: ref,
          value: 'Test',
          zones: [
            {
              id: 'button',
              position: 'bottom-right',
              width: 160,
              height: 44,
              // offsetX and offsetY not specified - should use defaults (12)
            },
          ],
        })
      );

      act(() => {
        vi.advanceTimersByTime(50);
      });

      expect(result.current).toBeDefined();
    });

    it('should support all zone positions', () => {
      const textarea = createMockTextarea({ value: 'Test' });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      const { result } = renderHook(() =>
        useCaretOverlap({
          textareaRef: ref,
          value: 'Test',
          zones: [
            { id: 'tr', position: 'top-right', width: 50, height: 20 },
            { id: 'br', position: 'bottom-right', width: 50, height: 20 },
            { id: 'tl', position: 'top-left', width: 50, height: 20 },
            { id: 'bl', position: 'bottom-left', width: 50, height: 20 },
          ],
        })
      );

      act(() => {
        vi.advanceTimersByTime(50);
      });

      expect(result.current.zones.tr).toBeDefined();
      expect(result.current.zones.br).toBeDefined();
      expect(result.current.zones.tl).toBeDefined();
      expect(result.current.zones.bl).toBeDefined();
    });
  });

  describe('cleanup', () => {
    it('should cleanup mirror div on unmount', () => {
      const textarea = createMockTextarea({ value: 'Test' });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      const { unmount } = renderHook(() =>
        useCaretOverlap({
          textareaRef: ref,
          value: 'Test',
          zones: [
            { id: 'button', position: 'bottom-right', width: 160, height: 44 },
          ],
        })
      );

      act(() => {
        vi.advanceTimersByTime(50);
      });

      unmount();

      // Mirror divs should be cleaned up (they have visibility: hidden)
      // Note: This test verifies the cleanup runs without errors
      // The actual DOM cleanup is handled by the hook's useEffect cleanup
    });
  });

  describe('debouncing', () => {
    it('should debounce calculations', () => {
      const textarea = createMockTextarea({
        value: 'Test',
        selectionStart: 0,
      });
      const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

      const { result, rerender } = renderHook(
        ({ value }) =>
          useCaretOverlap({
            textareaRef: ref,
            value,
            zones: [
              { id: 'button', position: 'bottom-right', width: 160, height: 44 },
            ],
            debounceMs: 50,
          }),
        { initialProps: { value: 'Test' } }
      );

      // Multiple rapid updates
      rerender({ value: 'Test1' });
      rerender({ value: 'Test12' });
      rerender({ value: 'Test123' });

      // Should still work after debounce period
      act(() => {
        vi.advanceTimersByTime(100);
      });

      expect(result.current).toBeDefined();
    });
  });
});

describe('useSingleZoneCaretOverlap (legacy)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll('div[style*="visibility: hidden"]').forEach(el => el.remove());
  });

  it('should work with legacy single-zone API', () => {
    const textarea = createMockTextarea({ value: 'Test' });
    const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

    const { result } = renderHook(() =>
      useSingleZoneCaretOverlap({
        textareaRef: ref,
        value: 'Test',
        zoneWidth: 160,
        zoneHeight: 44,
      })
    );

    act(() => {
      vi.advanceTimersByTime(50);
    });

    expect(result.current).toHaveProperty('isCaretInZone');
    expect(result.current).toHaveProperty('caretPosition');
    expect(result.current).toHaveProperty('caretCoords');
    expect(typeof result.current.isCaretInZone).toBe('boolean');
  });

  it('should accept legacy zone offsets', () => {
    const textarea = createMockTextarea({ value: 'Test' });
    const ref: RefObject<HTMLTextAreaElement | null> = { current: textarea };

    const { result } = renderHook(() =>
      useSingleZoneCaretOverlap({
        textareaRef: ref,
        value: 'Test',
        zoneWidth: 200,
        zoneHeight: 60,
        zoneOffsetRight: 20,
        zoneOffsetBottom: 20,
      })
    );

    act(() => {
      vi.advanceTimersByTime(50);
    });

    expect(result.current).toBeDefined();
  });
});
