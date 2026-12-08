// @vitest-environment jsdom
/**
 * Unit Tests for useClipAnimation Hook
 *
 * Story 4: Animation System
 * Tests animation editing, presets, and Auto-Link functionality.
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useClipAnimation } from '@/components/shared/ExportStudio/TimelineEditor/hooks/useClipAnimation';
import type {
  ImageTimelineClip,
  ClipAnimation,
} from '@/components/shared/ExportStudio/TimelineEditor/TimelineEditor.types';

// ============================================================================
// Test Data
// ============================================================================

const createMockClip = (
  id: string,
  momentId: string = 'm1',
  animation?: ClipAnimation
): ImageTimelineClip => ({
  type: 'image' as const,
  id,
  momentId,
  sectionId: 's1',
  startTime: 0,
  endTime: 3,
  duration: 3,
  imageUrl: 'https://example.com/image.jpg',
  title: `Test Clip ${id}`,
  animation,
});

const defaultAnimation: ClipAnimation = {
  startPosition: { x: 0, y: 0 },
  startScale: 1.0,
  endPosition: { x: 0.1, y: 0.1 },
  endScale: 1.15,
  preset: 'ken-burns',
  easing: 'ease-in-out',
};

// ============================================================================
// Tests
// ============================================================================

describe('useClipAnimation', () => {
  let mockOnUpdate: (clipId: string, animation: ClipAnimation) => void;

  beforeEach(() => {
    mockOnUpdate = vi.fn();
  });

  // ==========================================================================
  // Basic State
  // ==========================================================================

  describe('Basic State', () => {
    test('returns default animation when clip has no animation', () => {
      const clip = createMockClip('1');

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      expect(result.current.animation).toBeDefined();
      expect(result.current.animation.preset).toBe('ken-burns');
      expect(result.current.animation.easing).toBe('linear');
    });

    test('returns clip animation when present', () => {
      const customAnimation: ClipAnimation = {
        startPosition: { x: 0.5, y: -0.5 },
        startScale: 1.2,
        endPosition: { x: -0.5, y: 0.5 },
        endScale: 1.0,
        preset: 'custom',
        easing: 'linear',
      };
      const clip = createMockClip('1', 'm1', customAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      expect(result.current.animation).toEqual(customAnimation);
    });

    test('returns presets list', () => {
      const clip = createMockClip('1');

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      expect(result.current.presets).toBeDefined();
      expect(result.current.presets.length).toBeGreaterThanOrEqual(10);
      expect(result.current.presets.some((p) => p.id === 'ken-burns')).toBe(true);
      expect(result.current.presets.some((p) => p.id === 'zoom-in')).toBe(true);
    });
  });

  // ==========================================================================
  // Preset Selection
  // ==========================================================================

  describe('Preset Selection', () => {
    test('selectPreset applies preset values', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.selectPreset('zoom-in');
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          preset: 'zoom-in',
          startScale: 1.0,
          endScale: 1.3,
          easing: 'ease-in',
        })
      );
    });

    test('selectPreset for static preset has no movement', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.selectPreset('static');
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          preset: 'static',
          startPosition: { x: 0, y: 0 },
          endPosition: { x: 0, y: 0 },
          startScale: 1.0,
          endScale: 1.0,
        })
      );
    });

    test('selectPreset does nothing when clip is null', () => {
      const { result } = renderHook(() =>
        useClipAnimation({ clip: null, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.selectPreset('zoom-in');
      });

      expect(mockOnUpdate).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // Manual Position/Scale Updates
  // ==========================================================================

  describe('Manual Updates', () => {
    test('setStartPosition updates position and marks as custom', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.setStartPosition({ x: 0.5, y: -0.5 });
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          startPosition: { x: 0.5, y: -0.5 },
          preset: 'custom',
        })
      );
    });

    test('setEndPosition updates position and marks as custom', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.setEndPosition({ x: -0.3, y: 0.2 });
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          endPosition: { x: -0.3, y: 0.2 },
          preset: 'custom',
        })
      );
    });

    test('setStartScale clamps value to valid range', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      // Test below minimum (0.8)
      act(() => {
        result.current.setStartScale(0.5);
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          startScale: 0.8, // Clamped to min
        })
      );

      (mockOnUpdate as any).mockClear();

      // Test above maximum (2.0)
      act(() => {
        result.current.setStartScale(2.5);
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          startScale: 2.0, // Clamped to max
        })
      );
    });

    test('setEndScale clamps value to valid range', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.setEndScale(0.3);
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          endScale: 0.8, // Clamped to min
        })
      );
    });

    test('setEasing updates easing function', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.setEasing('linear');
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          easing: 'linear',
          preset: 'custom',
        })
      );
    });
  });

  // ==========================================================================
  // Auto-Link Feature
  // ==========================================================================

  describe('Auto-Link Feature', () => {
    test('canAutoLink is false when no previous clip', () => {
      const clip = createMockClip('1');

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip: null })
      );

      expect(result.current.canAutoLink).toBe(false);
    });

    test('canAutoLink is false when clips have different momentId', () => {
      const clip = createMockClip('2', 'm2');
      const previousClip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      expect(result.current.canAutoLink).toBe(false);
    });

    test('canAutoLink is true when clips share same momentId', () => {
      const clip = createMockClip('2', 'm1');
      const previousClip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      expect(result.current.canAutoLink).toBe(true);
    });

    test('enableAutoLink copies end values from previous clip', () => {
      const previousAnimation: ClipAnimation = {
        ...defaultAnimation,
        endPosition: { x: 0.3, y: -0.2 },
        endScale: 1.25,
      };
      const previousClip = createMockClip('1', 'm1', previousAnimation);
      const clip = createMockClip('2', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      act(() => {
        result.current.enableAutoLink();
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '2',
        expect.objectContaining({
          startPosition: { x: 0.3, y: -0.2 },
          startScale: 1.25,
        })
      );
    });

    test('isAutoLinked is true when start matches previous end', () => {
      const previousAnimation: ClipAnimation = {
        ...defaultAnimation,
        endPosition: { x: 0.3, y: -0.2 },
        endScale: 1.25,
      };
      const previousClip = createMockClip('1', 'm1', previousAnimation);

      const linkedAnimation: ClipAnimation = {
        ...defaultAnimation,
        startPosition: { x: 0.3, y: -0.2 },
        startScale: 1.25,
      };
      const clip = createMockClip('2', 'm1', linkedAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      expect(result.current.isAutoLinked).toBe(true);
    });

    test('isAutoLinked is false when start does not match previous end', () => {
      const previousAnimation: ClipAnimation = {
        ...defaultAnimation,
        endPosition: { x: 0.3, y: -0.2 },
        endScale: 1.25,
      };
      const previousClip = createMockClip('1', 'm1', previousAnimation);

      const clip = createMockClip('2', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      expect(result.current.isAutoLinked).toBe(false);
    });

    test('enableAutoLink does nothing when no previous clip animation', () => {
      const previousClip = createMockClip('1', 'm1'); // No animation
      const clip = createMockClip('2', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      act(() => {
        result.current.enableAutoLink();
      });

      expect(mockOnUpdate).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // Update Animation
  // ==========================================================================

  describe('updateAnimation', () => {
    test('updateAnimation merges partial values', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.updateAnimation({
          startScale: 1.1,
          endScale: 1.4,
        });
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          startScale: 1.1,
          endScale: 1.4,
          preset: 'custom', // Marked as custom
        })
      );
    });

    test('updateAnimation preserves existing values', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.updateAnimation({ easing: 'ease-out' });
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({
          // Original values preserved
          startPosition: defaultAnimation.startPosition,
          endPosition: defaultAnimation.endPosition,
          startScale: defaultAnimation.startScale,
          endScale: defaultAnimation.endScale,
          // Updated value
          easing: 'ease-out',
        })
      );
    });

    test('updateAnimation does nothing when clip is null', () => {
      const { result } = renderHook(() =>
        useClipAnimation({ clip: null, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.updateAnimation({ startScale: 1.2 });
      });

      expect(mockOnUpdate).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // Match Previous Feature
  // ==========================================================================

  describe('Match Previous Feature', () => {
    test('canMatchPrevious is false when no previous clip', () => {
      const clip = createMockClip('1');

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip: null })
      );

      expect(result.current.canMatchPrevious).toBe(false);
    });

    test('canMatchPrevious is true when any previous image clip exists (different momentId)', () => {
      const clip = createMockClip('2', 'm2', defaultAnimation);
      const previousClip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      expect(result.current.canMatchPrevious).toBe(true);
    });

    test('canMatchPrevious is true when previous clip has same momentId', () => {
      const clip = createMockClip('2', 'm1', defaultAnimation);
      const previousClip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      expect(result.current.canMatchPrevious).toBe(true);
    });

    test('matchPreviousStart copies end values from previous clip (different image)', () => {
      const previousAnimation: ClipAnimation = {
        ...defaultAnimation,
        endPosition: { x: 0.5, y: -0.3 },
        endScale: 1.4,
      };
      const previousClip = createMockClip('1', 'm1', previousAnimation);
      const clip = createMockClip('2', 'm2', defaultAnimation); // Different momentId

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      act(() => {
        result.current.matchPreviousStart();
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '2',
        expect.objectContaining({
          startPosition: { x: 0.5, y: -0.3 },
          startScale: 1.4,
        })
      );
    });

    test('matchPreviousStart does nothing when no previous clip animation', () => {
      const previousClip = createMockClip('1', 'm1'); // No animation
      const clip = createMockClip('2', 'm2', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      act(() => {
        result.current.matchPreviousStart();
      });

      expect(mockOnUpdate).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // Match Lock Feature
  // ==========================================================================

  describe('Match Lock Feature', () => {
    test('isMatchLocked is false by default', () => {
      const clip = createMockClip('1', 'm1', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      expect(result.current.isMatchLocked).toBe(false);
    });

    test('isMatchLocked is true when animation has matchPreviousLocked', () => {
      const lockedAnimation: ClipAnimation = {
        ...defaultAnimation,
        matchPreviousLocked: true,
      };
      const clip = createMockClip('1', 'm1', lockedAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate })
      );

      expect(result.current.isMatchLocked).toBe(true);
    });

    test('toggleMatchLock enables lock and syncs start values', () => {
      const previousAnimation: ClipAnimation = {
        ...defaultAnimation,
        endPosition: { x: 0.7, y: -0.1 },
        endScale: 1.3,
      };
      const previousClip = createMockClip('1', 'm1', previousAnimation);
      const clip = createMockClip('2', 'm2', defaultAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      act(() => {
        result.current.toggleMatchLock();
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '2',
        expect.objectContaining({
          startPosition: { x: 0.7, y: -0.1 },
          startScale: 1.3,
          matchPreviousLocked: true,
        })
      );
    });

    test('toggleMatchLock disables lock by clearing the flag', () => {
      const lockedAnimation: ClipAnimation = {
        ...defaultAnimation,
        matchPreviousLocked: true,
      };
      const previousClip = createMockClip('1', 'm1', defaultAnimation);
      const clip = createMockClip('2', 'm2', lockedAnimation);

      const { result } = renderHook(() =>
        useClipAnimation({ clip, onUpdate: mockOnUpdate, previousClip })
      );

      act(() => {
        result.current.toggleMatchLock();
      });

      expect(mockOnUpdate).toHaveBeenCalledWith(
        '2',
        expect.objectContaining({
          matchPreviousLocked: undefined,
        })
      );
    });

    test('toggleMatchLock does nothing when clip is null', () => {
      const { result } = renderHook(() =>
        useClipAnimation({ clip: null, onUpdate: mockOnUpdate })
      );

      act(() => {
        result.current.toggleMatchLock();
      });

      expect(mockOnUpdate).not.toHaveBeenCalled();
    });
  });
});
