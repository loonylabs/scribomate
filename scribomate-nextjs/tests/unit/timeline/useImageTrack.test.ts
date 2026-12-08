// @vitest-environment jsdom
/**
 * Unit tests for useImageTrack hook
 *
 * Tests all clip operations: move, resize, split, select, remove, animation updates.
 *
 * Story 2: Image Track unit tests.
 */

import { describe, test, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useImageTrack } from '@/components/shared/ExportStudio/TimelineEditor/hooks/useImageTrack';
import type { TimelineClip, ImageTimelineClip, SFXTimelineClip } from '@/components/shared/ExportStudio/TimelineEditor/TimelineEditor.types';

// ============================================================================
// Test Data
// ============================================================================

function createMockClip(overrides: Partial<ImageTimelineClip> = {}): ImageTimelineClip {
  return {
    type: 'image' as const,
    id: 'clip-1',
    momentId: 'moment-1',
    sectionId: 'section-1',
    startTime: 0,
    endTime: 3,
    duration: 3,
    imageUrl: 'https://example.com/image1.jpg',
    title: 'Test Clip 1',
    animation: {
      startPosition: { x: 0, y: 0 },
      startScale: 1.0,
      endPosition: { x: 0.1, y: 0.1 },
      endScale: 1.15,
      preset: 'ken-burns',
      easing: 'ease-in-out',
    },
    ...overrides,
  };
}

const mockClips: ImageTimelineClip[] = [
  createMockClip({ id: '1', momentId: 'm1', startTime: 0, endTime: 3, duration: 3, title: 'Clip 1' }),
  createMockClip({ id: '2', momentId: 'm2', startTime: 3, endTime: 6, duration: 3, title: 'Clip 2' }),
  createMockClip({ id: '3', momentId: 'm3', startTime: 6, endTime: 9, duration: 3, title: 'Clip 3' }),
];

// ============================================================================
// Tests
// ============================================================================

describe('useImageTrack', () => {
  describe('initialization', () => {
    test('initializes with provided clips', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      expect(result.current.clips).toHaveLength(3);
      expect(result.current.selectedClipId).toBeNull();
      expect(result.current.selectedClip).toBeNull();
    });

    test('returns sorted clips by startTime', () => {
      const unsortedClips: TimelineClip[] = [
        createMockClip({ id: 'b', startTime: 5, endTime: 8, duration: 3 }),
        createMockClip({ id: 'a', startTime: 0, endTime: 3, duration: 3 }),
        createMockClip({ id: 'c', startTime: 2, endTime: 5, duration: 3 }),
      ];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: unsortedClips })
      );

      expect(result.current.clips[0].id).toBe('a');
      expect(result.current.clips[1].id).toBe('c');
      expect(result.current.clips[2].id).toBe('b');
    });

    test('handles empty initial clips', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: [] })
      );

      expect(result.current.clips).toHaveLength(0);
    });
  });

  describe('selectClip', () => {
    test('selects a clip by ID', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.selectClip('2');
      });

      expect(result.current.selectedClipId).toBe('2');
      expect(result.current.selectedClip?.id).toBe('2');
      expect(result.current.selectedClip?.title).toBe('Clip 2');
    });

    test('deselects with null', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.selectClip('1');
      });
      expect(result.current.selectedClipId).toBe('1');

      act(() => {
        result.current.selectClip(null);
      });
      expect(result.current.selectedClipId).toBeNull();
      expect(result.current.selectedClip).toBeNull();
    });
  });

  describe('moveClip', () => {
    test('moves clip to new start time while maintaining duration', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.moveClip('1', 1);
      });

      const clip = result.current.clips.find((c) => c.id === '1');
      expect(clip?.startTime).toBe(1);
      expect(clip?.endTime).toBe(4); // Duration of 3 maintained
    });

    test('clamps start time to 0', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.moveClip('1', -5);
      });

      const clip = result.current.clips.find((c) => c.id === '1');
      expect(clip?.startTime).toBe(0);
      expect(clip?.endTime).toBe(3);
    });

    test('does nothing for non-existent clip', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      const initialClips = [...result.current.clips];

      act(() => {
        result.current.moveClip('non-existent', 5);
      });

      expect(result.current.clips).toEqual(initialClips);
    });
  });

  describe('resizeClip', () => {
    test('resizes clip from start edge', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.resizeClip('1', 'start', 1);
      });

      const clip = result.current.clips.find((c) => c.id === '1');
      expect(clip?.startTime).toBe(1);
      expect(clip?.endTime).toBe(3); // End unchanged
      expect(clip?.duration).toBe(2);
    });

    test('resizes clip from end edge', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.resizeClip('1', 'end', 5);
      });

      const clip = result.current.clips.find((c) => c.id === '1');
      expect(clip?.startTime).toBe(0);
      expect(clip?.endTime).toBe(5);
      expect(clip?.duration).toBe(5);
    });

    test('enforces minimum clip duration on start resize', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips, minClipDuration: 0.5 })
      );

      act(() => {
        // Try to resize start to be past end - minDuration
        result.current.resizeClip('1', 'start', 2.8);
      });

      const clip = result.current.clips.find((c) => c.id === '1');
      // Start should be clamped to endTime - minDuration = 3 - 0.5 = 2.5
      expect(clip?.startTime).toBe(2.5);
      expect(clip?.duration).toBeGreaterThanOrEqual(0.5);
    });

    test('enforces minimum clip duration on end resize', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips, minClipDuration: 0.5 })
      );

      act(() => {
        // Try to resize end to be before start + minDuration
        result.current.resizeClip('1', 'end', 0.3);
      });

      const clip = result.current.clips.find((c) => c.id === '1');
      // End should be clamped to startTime + minDuration = 0 + 0.5 = 0.5
      expect(clip?.endTime).toBe(0.5);
      expect(clip?.duration).toBeGreaterThanOrEqual(0.5);
    });

    // SFX/Music clips: trimming the start edge must shift sourceOffset into the
    // source audio, so the visible "right side" content stays at the same
    // timeline position. Read consumers (waveform render, preview playback,
    // Remotion Audio.startFrom) all rely on this field — see fix branch
    // fix/timeline-audio-trim-waveform-sync.
    test('start-trim on SFX clip increments sourceOffset and keeps endTime fixed', () => {
      const sfxClip: SFXTimelineClip = {
        type: 'sfx',
        id: 'sfx-1',
        startTime: 5,
        endTime: 10,
        duration: 5,
        title: 'Test SFX',
        sfxUrl: 'https://example.com/sfx.mp3',
        category: 'impact',
        volume: 1,
        playbackRate: 1,
      };
      const { result } = renderHook(() => useImageTrack({ initialClips: [sfxClip] }));

      act(() => {
        // Drag left handle from t=5 to t=7 → trim 2s from the left
        result.current.resizeClip('sfx-1', 'start', 7);
      });

      const trimmed = result.current.clips.find((c) => c.id === 'sfx-1') as SFXTimelineClip;
      expect(trimmed.startTime).toBe(7);
      expect(trimmed.endTime).toBe(10); // right edge unchanged
      expect(trimmed.duration).toBe(3);
      expect(trimmed.sourceOffset).toBe(2); // first 2s of source skipped
    });

    test('start-trim on SFX clip with playbackRate scales sourceOffset to source-time', () => {
      const sfxClip: SFXTimelineClip = {
        type: 'sfx',
        id: 'sfx-2',
        startTime: 0,
        endTime: 4,
        duration: 4,
        title: 'Fast SFX',
        sfxUrl: 'https://example.com/sfx.mp3',
        category: 'impact',
        volume: 1,
        playbackRate: 2, // source plays 2x faster
      };
      const { result } = renderHook(() => useImageTrack({ initialClips: [sfxClip] }));

      act(() => {
        // Drag left handle 1s right on the timeline (= 2s in source-time at 2x rate)
        result.current.resizeClip('sfx-2', 'start', 1);
      });

      const trimmed = result.current.clips.find((c) => c.id === 'sfx-2') as SFXTimelineClip;
      expect(trimmed.startTime).toBe(1);
      expect(trimmed.endTime).toBe(4);
      expect(trimmed.sourceOffset).toBe(2); // 1s timeline × 2x rate = 2s source
    });

    test('end-trim on SFX clip leaves sourceOffset untouched', () => {
      const sfxClip: SFXTimelineClip = {
        type: 'sfx',
        id: 'sfx-3',
        startTime: 0,
        endTime: 5,
        duration: 5,
        title: 'Test SFX',
        sfxUrl: 'https://example.com/sfx.mp3',
        category: 'impact',
        volume: 1,
        playbackRate: 1,
        sourceOffset: 1.5,
      };
      const { result } = renderHook(() => useImageTrack({ initialClips: [sfxClip] }));

      act(() => {
        // Drag right handle from t=5 to t=3 → trim 2s from the right
        result.current.resizeClip('sfx-3', 'end', 3);
      });

      const trimmed = result.current.clips.find((c) => c.id === 'sfx-3') as SFXTimelineClip;
      expect(trimmed.startTime).toBe(0);
      expect(trimmed.endTime).toBe(3);
      expect(trimmed.sourceOffset).toBe(1.5); // unchanged
    });

    // Dragging the LEFT handle past the start of the source audio used to grow
    // the clip indefinitely (sourceOffset clamped at 0 while startTime kept
    // shrinking). That visual-only drift triggered downstream chaos (Remotion
    // empty-src loop). The drag must now stop at the position where sourceOffset
    // would clamp to 0.
    test('start-trim on SFX clip with sourceOffset=0 cannot extend further left', () => {
      const sfxClip: SFXTimelineClip = {
        type: 'sfx',
        id: 'sfx-4',
        startTime: 5,
        endTime: 8,
        duration: 3,
        title: 'Fresh SFX',
        sfxUrl: 'https://example.com/sfx.mp3',
        category: 'impact',
        volume: 1,
        playbackRate: 1,
        sourceOffset: 0,
      };
      const { result } = renderHook(() => useImageTrack({ initialClips: [sfxClip] }));

      act(() => {
        // Try to drag left handle from t=5 to t=2 (3 seconds left of original)
        result.current.resizeClip('sfx-4', 'start', 2);
      });

      const trimmed = result.current.clips.find((c) => c.id === 'sfx-4') as SFXTimelineClip;
      expect(trimmed.startTime).toBe(5); // clamped — drag did not move
      expect(trimmed.endTime).toBe(8);
      expect(trimmed.sourceOffset).toBe(0);
    });

    test('start-trim with sourceOffset=2 can drag left up to 2 seconds (reclaim trimmed audio)', () => {
      const sfxClip: SFXTimelineClip = {
        type: 'sfx',
        id: 'sfx-5',
        startTime: 5,
        endTime: 8,
        duration: 3,
        title: 'Pre-trimmed SFX',
        sfxUrl: 'https://example.com/sfx.mp3',
        category: 'impact',
        volume: 1,
        playbackRate: 1,
        sourceOffset: 2, // earlier 2s of source were trimmed away
      };
      const { result } = renderHook(() => useImageTrack({ initialClips: [sfxClip] }));

      act(() => {
        // Drag left handle from t=5 to t=2 → wants to extend 3s left, but source
        // only allows 2s (sourceOffset=2). Should clamp to t=3.
        result.current.resizeClip('sfx-5', 'start', 2);
      });

      const trimmed = result.current.clips.find((c) => c.id === 'sfx-5') as SFXTimelineClip;
      expect(trimmed.startTime).toBe(3); // clamped at startTime - sourceOffset/rate = 5 - 2/1
      expect(trimmed.endTime).toBe(8);
      expect(trimmed.sourceOffset).toBe(0); // fully reclaimed
    });
  });

  describe('splitClip', () => {
    test('splits clip at given time', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips, minClipDuration: 0.5 })
      );

      let splitResult: ReturnType<typeof result.current.splitClip> = null as any;
      act(() => {
        splitResult = result.current.splitClip('1', 1.5);
      });

      expect(splitResult).not.toBeNull();
      expect(result.current.clips).toHaveLength(4); // Original 3 - 1 + 2 = 4

      // Find the two new clips
      const clipA = result.current.clips.find((c) => c.id === '1-a');
      const clipB = result.current.clips.find((c) => c.id === '1-b');

      expect(clipA).toBeDefined();
      expect(clipB).toBeDefined();
      expect(clipA?.startTime).toBe(0);
      expect(clipA?.endTime).toBe(1.5);
      expect(clipB?.startTime).toBe(1.5);
      expect(clipB?.endTime).toBe(3);
    });

    test('returns null if split too close to start', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips, minClipDuration: 0.5 })
      );

      let splitResult: ReturnType<typeof result.current.splitClip> = null as any;
      act(() => {
        splitResult = result.current.splitClip('1', 0.3); // Too close to start
      });

      expect(splitResult).toBeNull();
      expect(result.current.clips).toHaveLength(3); // No change
    });

    test('returns null if split too close to end', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips, minClipDuration: 0.5 })
      );

      let splitResult: ReturnType<typeof result.current.splitClip> = null as any;
      act(() => {
        splitResult = result.current.splitClip('1', 2.8); // Too close to end
      });

      expect(splitResult).toBeNull();
      expect(result.current.clips).toHaveLength(3);
    });

    test('selects first part after split', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips, minClipDuration: 0.5 })
      );

      act(() => {
        result.current.splitClip('1', 1.5);
      });

      expect(result.current.selectedClipId).toBe('1-a');
    });

    test('second part gets default animation with fade-black transitions', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips, minClipDuration: 0.5 })
      );

      act(() => {
        result.current.splitClip('1', 1.5);
      });

      const clipB = result.current.clips.find((c) => c.id === '1-b') as ImageTimelineClip | undefined;
      expect(clipB?.animation).toBeDefined();
      expect(clipB?.animation?.preset).toBe('ken-burns');
      expect(clipB?.animation?.easing).toBe('linear');
      expect(clipB?.animation?.entryTransition).toEqual({ type: 'fade-black', duration: 0.5 });
      expect(clipB?.animation?.exitTransition).toEqual({ type: 'fade-black', duration: 0.5 });
    });
  });

  describe('removeClip', () => {
    test('removes a clip', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.removeClip('2');
      });

      expect(result.current.clips).toHaveLength(2);
      expect(result.current.clips.find((c) => c.id === '2')).toBeUndefined();
    });

    test('clears selection if removed clip was selected', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.selectClip('2');
      });
      expect(result.current.selectedClipId).toBe('2');

      act(() => {
        result.current.removeClip('2');
      });

      expect(result.current.selectedClipId).toBeNull();
    });

    test('keeps selection if different clip was removed', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.selectClip('1');
      });

      act(() => {
        result.current.removeClip('2');
      });

      expect(result.current.selectedClipId).toBe('1');
    });
  });

  describe('addClip', () => {
    test('adds a new clip', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      const newClip = createMockClip({
        id: '4',
        momentId: 'm4',
        startTime: 9,
        endTime: 12,
        duration: 3,
        title: 'Clip 4',
      });

      act(() => {
        result.current.addClip(newClip);
      });

      expect(result.current.clips).toHaveLength(4);
      expect(result.current.clips.find((c) => c.id === '4')).toBeDefined();
    });
  });

  describe('setClipAnimation', () => {
    test('updates animation for a clip', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.setClipAnimation('1', {
          startPosition: { x: 0.5, y: 0.5 },
          startScale: 1.2,
          endPosition: { x: -0.5, y: -0.5 },
          endScale: 1.0,
          preset: 'custom',
          easing: 'linear',
        });
      });

      const clip = result.current.clips.find((c) => c.id === '1') as ImageTimelineClip | undefined;
      expect(clip?.animation?.preset).toBe('custom');
      expect(clip?.animation?.startScale).toBe(1.2);
      expect(clip?.animation?.easing).toBe('linear');
    });
  });

  describe('setClips', () => {
    test('replaces all clips', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      const newClips = [
        createMockClip({ id: 'new-1', title: 'New Clip' }),
      ];

      act(() => {
        result.current.setClips(newClips);
      });

      expect(result.current.clips).toHaveLength(1);
      expect(result.current.clips[0].id).toBe('new-1');
    });

    test('clears selection when clips are replaced', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.selectClip('1');
      });

      act(() => {
        result.current.setClips([]);
      });

      expect(result.current.selectedClipId).toBeNull();
    });
  });

  // ============================================================================
  // Linked Clips Tests (explicit linkedToClipId)
  // ============================================================================

  describe('linked clips (explicit linkedToClipId)', () => {
    // Create clips that simulate a split: linked-a → linked-b via linkedToClipId
    const linkedClips: TimelineClip[] = [
      createMockClip({
        id: 'linked-a',
        momentId: 'same-moment',
        startTime: 0,
        endTime: 2,
        duration: 2,
        title: 'Linked A',
        linkedToClipId: 'linked-b',
      }),
      createMockClip({
        id: 'linked-b',
        momentId: 'same-moment',
        startTime: 2,
        endTime: 5,
        duration: 3,
        title: 'Linked B',
      }),
      createMockClip({
        id: 'unlinked',
        momentId: 'different-moment',
        startTime: 5,
        endTime: 8,
        duration: 3,
        title: 'Unlinked',
      }),
    ];

    describe('moveClip with linked clips', () => {
      test('moving one linked clip moves the entire chain', () => {
        const { result } = renderHook(() =>
          useImageTrack({ initialClips: linkedClips })
        );

        // Move linked-b to the right by 1 second
        act(() => {
          result.current.moveClip('linked-b', 3);
        });

        const clipA = result.current.clips.find((c) => c.id === 'linked-a');
        const clipB = result.current.clips.find((c) => c.id === 'linked-b');
        const unlinked = result.current.clips.find((c) => c.id === 'unlinked');

        // Both linked clips should move by 1 second
        expect(clipA?.startTime).toBe(1);
        expect(clipA?.endTime).toBe(3);
        expect(clipB?.startTime).toBe(3);
        expect(clipB?.endTime).toBe(6);

        // Unlinked clip should not move
        expect(unlinked?.startTime).toBe(5);
        expect(unlinked?.endTime).toBe(8);
      });

      test('moving first linked clip moves the chain', () => {
        const { result } = renderHook(() =>
          useImageTrack({ initialClips: linkedClips })
        );

        // Move linked-a to the right by 2 seconds
        act(() => {
          result.current.moveClip('linked-a', 2);
        });

        const clipA = result.current.clips.find((c) => c.id === 'linked-a');
        const clipB = result.current.clips.find((c) => c.id === 'linked-b');

        // Both should move by 2 seconds
        expect(clipA?.startTime).toBe(2);
        expect(clipA?.endTime).toBe(4);
        expect(clipB?.startTime).toBe(4);
        expect(clipB?.endTime).toBe(7);
      });

      test('chain cannot move below time 0', () => {
        const { result } = renderHook(() =>
          useImageTrack({ initialClips: linkedClips })
        );

        // Try to move the chain to negative time
        act(() => {
          result.current.moveClip('linked-b', -5);
        });

        const clipA = result.current.clips.find((c) => c.id === 'linked-a');
        const clipB = result.current.clips.find((c) => c.id === 'linked-b');

        // First clip clamped to 0, chain maintains relative positions
        expect(clipA?.startTime).toBe(0);
        expect(clipA?.endTime).toBe(2);
        expect(clipB?.startTime).toBe(2);
        expect(clipB?.endTime).toBe(5);
      });

      test('moving unlinked clip does not affect linked chain', () => {
        const { result } = renderHook(() =>
          useImageTrack({ initialClips: linkedClips })
        );

        act(() => {
          result.current.moveClip('unlinked', 10);
        });

        const clipA = result.current.clips.find((c) => c.id === 'linked-a');
        const clipB = result.current.clips.find((c) => c.id === 'linked-b');
        const unlinked = result.current.clips.find((c) => c.id === 'unlinked');

        // Linked clips unchanged
        expect(clipA?.startTime).toBe(0);
        expect(clipB?.startTime).toBe(2);

        // Only unlinked clip moved
        expect(unlinked?.startTime).toBe(10);
      });
    });

    describe('resizeClip with linked clips', () => {
      test('resizing end of first clip adjusts start of adjacent linked clip', () => {
        const { result } = renderHook(() =>
          useImageTrack({ initialClips: linkedClips, minClipDuration: 0.5 })
        );

        // Resize linked-a's end to 3 (expand it)
        act(() => {
          result.current.resizeClip('linked-a', 'end', 3);
        });

        const clipA = result.current.clips.find((c) => c.id === 'linked-a');
        const clipB = result.current.clips.find((c) => c.id === 'linked-b');

        // Clip A expanded
        expect(clipA?.startTime).toBe(0);
        expect(clipA?.endTime).toBe(3);

        // Clip B's start adjusted to match (seamless connection)
        expect(clipB?.startTime).toBe(3);
        expect(clipB?.endTime).toBe(5);
      });

      test('resizing start of second clip adjusts end of adjacent linked clip', () => {
        const { result } = renderHook(() =>
          useImageTrack({ initialClips: linkedClips, minClipDuration: 0.5 })
        );

        // Resize linked-b's start to 1 (expand it by shrinking clip A)
        act(() => {
          result.current.resizeClip('linked-b', 'start', 1);
        });

        const clipA = result.current.clips.find((c) => c.id === 'linked-a');
        const clipB = result.current.clips.find((c) => c.id === 'linked-b');

        // Clip A's end adjusted to match
        expect(clipA?.startTime).toBe(0);
        expect(clipA?.endTime).toBe(1);

        // Clip B expanded
        expect(clipB?.startTime).toBe(1);
        expect(clipB?.endTime).toBe(5);
      });

      test('resize respects minimum duration of linked clip', () => {
        const { result } = renderHook(() =>
          useImageTrack({ initialClips: linkedClips, minClipDuration: 0.5 })
        );

        // Try to resize linked-a's end to consume most of linked-b
        act(() => {
          result.current.resizeClip('linked-a', 'end', 4.8);
        });

        const clipA = result.current.clips.find((c) => c.id === 'linked-a');
        const clipB = result.current.clips.find((c) => c.id === 'linked-b');

        // Clip A's end should be clamped so clip B keeps minimum duration (0.5)
        expect(clipA?.endTime).toBe(4.5); // 5 - 0.5 = 4.5
        expect(clipB?.startTime).toBe(4.5);
        expect(clipB?.duration).toBeGreaterThanOrEqual(0.5);
      });

      test('resizing unlinked clip does not affect linked clips', () => {
        const { result } = renderHook(() =>
          useImageTrack({ initialClips: linkedClips, minClipDuration: 0.5 })
        );

        // Resize unlinked clip
        act(() => {
          result.current.resizeClip('unlinked', 'start', 4);
        });

        const clipA = result.current.clips.find((c) => c.id === 'linked-a');
        const clipB = result.current.clips.find((c) => c.id === 'linked-b');
        const unlinked = result.current.clips.find((c) => c.id === 'unlinked');

        // Linked clips unchanged
        expect(clipA?.endTime).toBe(2);
        expect(clipB?.startTime).toBe(2);

        // Only unlinked clip resized
        expect(unlinked?.startTime).toBe(4);
      });
    });

    describe('three-clip chain', () => {
      const threeClipChain: TimelineClip[] = [
        createMockClip({
          id: 'chain-a',
          momentId: 'chain-moment',
          startTime: 0,
          endTime: 2,
          duration: 2,
          linkedToClipId: 'chain-b',
        }),
        createMockClip({
          id: 'chain-b',
          momentId: 'chain-moment',
          startTime: 2,
          endTime: 4,
          duration: 2,
          linkedToClipId: 'chain-c',
        }),
        createMockClip({
          id: 'chain-c',
          momentId: 'chain-moment',
          startTime: 4,
          endTime: 6,
          duration: 2,
        }),
      ];

      test('moving middle clip moves entire chain', () => {
        const { result } = renderHook(() =>
          useImageTrack({ initialClips: threeClipChain })
        );

        // Move middle clip right by 1 second
        act(() => {
          result.current.moveClip('chain-b', 3);
        });

        const clipA = result.current.clips.find((c) => c.id === 'chain-a');
        const clipB = result.current.clips.find((c) => c.id === 'chain-b');
        const clipC = result.current.clips.find((c) => c.id === 'chain-c');

        // All three clips should move together
        expect(clipA?.startTime).toBe(1);
        expect(clipA?.endTime).toBe(3);
        expect(clipB?.startTime).toBe(3);
        expect(clipB?.endTime).toBe(5);
        expect(clipC?.startTime).toBe(5);
        expect(clipC?.endTime).toBe(7);
      });
    });
  });

  // ============================================================================
  // Link Chain Movement Tests
  // ============================================================================

  describe('link chain movement', () => {
    // A is linked to B, B is linked to C — three clips forming a link chain
    const linkChainClips: TimelineClip[] = [
      createMockClip({
        id: 'link-a',
        momentId: 'ma',
        startTime: 0,
        endTime: 2,
        duration: 2,
        title: 'Link A',
        linkedToClipId: 'link-b',
      }),
      createMockClip({
        id: 'link-b',
        momentId: 'mb',
        startTime: 2,
        endTime: 4,
        duration: 2,
        title: 'Link B',
        linkedToClipId: 'link-c',
      }),
      createMockClip({
        id: 'link-c',
        momentId: 'mc',
        startTime: 4,
        endTime: 6,
        duration: 2,
        title: 'Link C',
      }),
      createMockClip({
        id: 'free',
        momentId: 'mf',
        startTime: 8,
        endTime: 10,
        duration: 2,
        title: 'Free Clip',
      }),
    ];

    test('moving rightmost clip (anchor) moves entire link chain', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: linkChainClips })
      );

      // Move link-c (anchor) right by 1 second
      act(() => {
        result.current.moveClip('link-c', 5);
      });

      const a = result.current.clips.find((c) => c.id === 'link-a');
      const b = result.current.clips.find((c) => c.id === 'link-b');
      const c = result.current.clips.find((c) => c.id === 'link-c');
      const free = result.current.clips.find((c) => c.id === 'free');

      // All linked clips moved by +1
      expect(a?.startTime).toBe(1);
      expect(a?.endTime).toBe(3);
      expect(b?.startTime).toBe(3);
      expect(b?.endTime).toBe(5);
      expect(c?.startTime).toBe(5);
      expect(c?.endTime).toBe(7);

      // Free clip untouched
      expect(free?.startTime).toBe(8);
    });

    test('moving leftmost clip (link-a) moves entire link chain', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: linkChainClips })
      );

      // Move link-a right by 2 seconds
      act(() => {
        result.current.moveClip('link-a', 2);
      });

      const a = result.current.clips.find((c) => c.id === 'link-a');
      const b = result.current.clips.find((c) => c.id === 'link-b');
      const c = result.current.clips.find((c) => c.id === 'link-c');

      // All linked clips moved by +2
      expect(a?.startTime).toBe(2);
      expect(a?.endTime).toBe(4);
      expect(b?.startTime).toBe(4);
      expect(b?.endTime).toBe(6);
      expect(c?.startTime).toBe(6);
      expect(c?.endTime).toBe(8);
    });

    test('moving middle clip (link-b) moves entire link chain', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: linkChainClips })
      );

      // Move link-b right by 1 second
      act(() => {
        result.current.moveClip('link-b', 3);
      });

      const a = result.current.clips.find((c) => c.id === 'link-a');
      const b = result.current.clips.find((c) => c.id === 'link-b');
      const c = result.current.clips.find((c) => c.id === 'link-c');

      // All moved by +1
      expect(a?.startTime).toBe(1);
      expect(a?.endTime).toBe(3);
      expect(b?.startTime).toBe(3);
      expect(b?.endTime).toBe(5);
      expect(c?.startTime).toBe(5);
      expect(c?.endTime).toBe(7);
    });

    test('link chain cannot move below time 0', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: linkChainClips })
      );

      // Try to move link-b far to the left (would push link-a below 0)
      act(() => {
        result.current.moveClip('link-b', -5);
      });

      const a = result.current.clips.find((c) => c.id === 'link-a');
      const b = result.current.clips.find((c) => c.id === 'link-b');
      const c = result.current.clips.find((c) => c.id === 'link-c');

      // Clamped so link-a stays at 0
      expect(a?.startTime).toBe(0);
      expect(a?.endTime).toBe(2);
      expect(b?.startTime).toBe(2);
      expect(b?.endTime).toBe(4);
      expect(c?.startTime).toBe(4);
      expect(c?.endTime).toBe(6);
    });

    test('free clip does not move with link chain', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: linkChainClips })
      );

      act(() => {
        result.current.moveClip('link-b', 3);
      });

      const free = result.current.clips.find((c) => c.id === 'free');
      expect(free?.startTime).toBe(8);
      expect(free?.endTime).toBe(10);
    });

    test('moving free clip does not affect link chain', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: linkChainClips })
      );

      act(() => {
        result.current.moveClip('free', 12);
      });

      const a = result.current.clips.find((c) => c.id === 'link-a');
      const b = result.current.clips.find((c) => c.id === 'link-b');
      const c = result.current.clips.find((c) => c.id === 'link-c');
      const free = result.current.clips.find((c) => c.id === 'free');

      expect(a?.startTime).toBe(0);
      expect(b?.startTime).toBe(2);
      expect(c?.startTime).toBe(4);
      expect(free?.startTime).toBe(12);
    });

    test('two-clip link: moving linked clip moves both', () => {
      const twoClipLink: TimelineClip[] = [
        createMockClip({
          id: 'left',
          momentId: 'ml',
          startTime: 0,
          endTime: 3,
          duration: 3,
          linkedToClipId: 'right',
        }),
        createMockClip({
          id: 'right',
          momentId: 'mr',
          startTime: 3,
          endTime: 6,
          duration: 3,
        }),
      ];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: twoClipLink })
      );

      // Move left (the linked one)
      act(() => {
        result.current.moveClip('left', 1);
      });

      const left = result.current.clips.find((c) => c.id === 'left');
      const right = result.current.clips.find((c) => c.id === 'right');

      // Both moved by +1
      expect(left?.startTime).toBe(1);
      expect(left?.endTime).toBe(4);
      expect(right?.startTime).toBe(4);
      expect(right?.endTime).toBe(7);
    });
  });

  describe('linkAllClips', () => {
    test('links all image clips to their right neighbour', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.linkAllClips();
      });

      const clips = result.current.clips;
      const clip1 = clips.find((c) => c.id === '1') as ImageTimelineClip;
      const clip2 = clips.find((c) => c.id === '2') as ImageTimelineClip;
      const clip3 = clips.find((c) => c.id === '3') as ImageTimelineClip;

      expect(clip1.linkedToClipId).toBe('2');
      expect(clip2.linkedToClipId).toBe('3');
      expect(clip3.linkedToClipId).toBeUndefined();
    });

    test('is idempotent — calling twice yields same result', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      act(() => {
        result.current.linkAllClips();
      });
      const afterFirst = result.current.clips.map((c) => ({ id: c.id, linkedToClipId: (c as ImageTimelineClip).linkedToClipId }));

      act(() => {
        result.current.linkAllClips();
      });
      const afterSecond = result.current.clips.map((c) => ({ id: c.id, linkedToClipId: (c as ImageTimelineClip).linkedToClipId }));

      expect(afterSecond).toEqual(afterFirst);
    });

    test('links only unlinked clips when some are already linked', () => {
      const partiallyLinked: ImageTimelineClip[] = [
        createMockClip({ id: 'a', startTime: 0, endTime: 3, duration: 3, linkedToClipId: 'b' }),
        createMockClip({ id: 'b', startTime: 3, endTime: 6, duration: 3 }),
        createMockClip({ id: 'c', startTime: 6, endTime: 9, duration: 3 }),
      ];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: partiallyLinked })
      );

      act(() => {
        result.current.linkAllClips();
      });

      const clips = result.current.clips;
      const clipA = clips.find((c) => c.id === 'a') as ImageTimelineClip;
      const clipB = clips.find((c) => c.id === 'b') as ImageTimelineClip;
      const clipC = clips.find((c) => c.id === 'c') as ImageTimelineClip;

      expect(clipA.linkedToClipId).toBe('b');
      expect(clipB.linkedToClipId).toBe('c');
      expect(clipC.linkedToClipId).toBeUndefined();
    });

    test('does nothing with a single clip', () => {
      const singleClip = [createMockClip({ id: 'only' })];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: singleClip })
      );

      act(() => {
        result.current.linkAllClips();
      });

      const clip = result.current.clips.find((c) => c.id === 'only') as ImageTimelineClip;
      expect(clip.linkedToClipId).toBeUndefined();
    });

    test('does nothing with empty clips', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: [] })
      );

      act(() => {
        result.current.linkAllClips();
      });

      expect(result.current.clips).toHaveLength(0);
    });
  });

  // ============================================================================
  // Auto-Link Lock
  // ============================================================================

  describe('autoLinkEnabled', () => {
    test('defaults to false when not provided', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips })
      );

      expect(result.current.autoLinkEnabled).toBe(false);
    });

    test('initializes from prop', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: mockClips, autoLinkEnabled: true })
      );

      expect(result.current.autoLinkEnabled).toBe(true);
    });

    test('addClip without autoLink does NOT auto-link', () => {
      const clips = [
        createMockClip({ id: 'a', startTime: 0, endTime: 3, duration: 3 }),
        createMockClip({ id: 'b', startTime: 3, endTime: 6, duration: 3 }),
      ];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: clips, autoLinkEnabled: false })
      );

      const newClip = createMockClip({ id: 'c', startTime: 6, endTime: 9, duration: 3 });

      act(() => {
        result.current.addClip(newClip);
      });

      // Without autoLink, clips should NOT be auto-linked
      const clipA = result.current.clips.find((c) => c.id === 'a') as ImageTimelineClip;
      expect(clipA.linkedToClipId).toBeUndefined();
    });

    test('addClip with autoLink auto-links all clips', () => {
      const clips = [
        createMockClip({ id: 'a', startTime: 0, endTime: 3, duration: 3 }),
        createMockClip({ id: 'b', startTime: 3, endTime: 6, duration: 3 }),
      ];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: clips, autoLinkEnabled: true })
      );

      const newClip = createMockClip({ id: 'c', startTime: 6, endTime: 9, duration: 3 });

      act(() => {
        result.current.addClip(newClip);
      });

      // With autoLink, all clips should be linked to their right neighbour
      const clipA = result.current.clips.find((c) => c.id === 'a') as ImageTimelineClip;
      const clipB = result.current.clips.find((c) => c.id === 'b') as ImageTimelineClip;
      const clipC = result.current.clips.find((c) => c.id === 'c') as ImageTimelineClip;
      expect(clipA.linkedToClipId).toBe('b');
      expect(clipB.linkedToClipId).toBe('c');
      expect(clipC.linkedToClipId).toBeUndefined(); // Last clip has no right neighbour
    });

    test('splitClip with autoLink auto-links all clips including new halves', () => {
      const clips = [
        createMockClip({ id: 'a', startTime: 0, endTime: 3, duration: 3 }),
        createMockClip({ id: 'b', startTime: 3, endTime: 6, duration: 3 }),
      ];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: clips, autoLinkEnabled: true })
      );

      act(() => {
        result.current.splitClip('b', 4.5);
      });

      // After split: a, b-a, b-b — all auto-linked
      expect(result.current.clips).toHaveLength(3);
      const sorted = [...result.current.clips].sort((a, b) => a.startTime - b.startTime);
      const first = sorted[0] as ImageTimelineClip;
      const second = sorted[1] as ImageTimelineClip;
      const third = sorted[2] as ImageTimelineClip;

      expect(first.linkedToClipId).toBe(second.id);
      expect(second.linkedToClipId).toBe(third.id);
      expect(third.linkedToClipId).toBeUndefined();
    });

    test('removeClip with autoLink re-links remaining clips', () => {
      const clips = [
        createMockClip({ id: 'a', startTime: 0, endTime: 3, duration: 3 }),
        createMockClip({ id: 'b', startTime: 3, endTime: 6, duration: 3 }),
        createMockClip({ id: 'c', startTime: 6, endTime: 9, duration: 3 }),
      ];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: clips, autoLinkEnabled: true })
      );

      act(() => {
        result.current.removeClip('b');
      });

      // After remove: a, c — auto-linked
      expect(result.current.clips).toHaveLength(2);
      const clipA = result.current.clips.find((c) => c.id === 'a') as ImageTimelineClip;
      const clipC = result.current.clips.find((c) => c.id === 'c') as ImageTimelineClip;
      expect(clipA.linkedToClipId).toBe('c');
      expect(clipC.linkedToClipId).toBeUndefined();
    });

    test('setAutoLinkEnabled toggle causes next mutation to auto-link', () => {
      const clips = [
        createMockClip({ id: 'a', startTime: 0, endTime: 3, duration: 3 }),
        createMockClip({ id: 'b', startTime: 3, endTime: 6, duration: 3 }),
      ];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: clips, autoLinkEnabled: false })
      );

      // Initially not linked
      const clipABefore = result.current.clips.find((c) => c.id === 'a') as ImageTimelineClip;
      expect(clipABefore.linkedToClipId).toBeUndefined();

      // Enable auto-link — should immediately link all clips
      act(() => {
        result.current.setAutoLinkEnabled(true);
      });

      expect(result.current.autoLinkEnabled).toBe(true);
      const clipAAfter = result.current.clips.find((c) => c.id === 'a') as ImageTimelineClip;
      expect(clipAAfter.linkedToClipId).toBe('b');
    });

    test('single clip with autoLink does not crash', () => {
      const clips = [
        createMockClip({ id: 'only', startTime: 0, endTime: 3, duration: 3 }),
      ];

      const { result } = renderHook(() =>
        useImageTrack({ initialClips: clips, autoLinkEnabled: true })
      );

      // Should not crash, single clip has no right neighbour
      const clip = result.current.clips.find((c) => c.id === 'only') as ImageTimelineClip;
      expect(clip.linkedToClipId).toBeUndefined();
    });

    test('empty clips with autoLink does not crash', () => {
      const { result } = renderHook(() =>
        useImageTrack({ initialClips: [], autoLinkEnabled: true })
      );

      expect(result.current.clips).toHaveLength(0);

      // Adding a single clip should not crash
      act(() => {
        result.current.addClip(
          createMockClip({ id: 'solo', startTime: 0, endTime: 3, duration: 3 })
        );
      });

      expect(result.current.clips).toHaveLength(1);
    });
  });
});
