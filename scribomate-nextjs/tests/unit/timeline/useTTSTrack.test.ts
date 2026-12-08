// @vitest-environment jsdom
/**
 * Unit Tests for useTTSTrack Hook
 *
 * Story 3: TTS Track
 */

import { describe, test, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTTSTrack } from '@/components/shared/ExportStudio/TimelineEditor/hooks/useTTSTrack';
import type { AudioSegment } from '@/components/shared/ExportStudio/TimelineEditor/TimelineEditor.types';

const createMockSegments = (): AudioSegment[] => [
  {
    id: 'seg-1',
    sectionId: 'section-1',
    sourceStart: 0,
    sourceEnd: 3,
    sourceDuration: 3,
    timelineStart: 0,
    timelineEnd: 3,
    playbackRate: 1.0,
  },
  {
    id: 'seg-2',
    sectionId: 'section-1',
    sourceStart: 3.5,
    sourceEnd: 7,
    sourceDuration: 3.5,
    timelineStart: 3,
    timelineEnd: 6.5,
    playbackRate: 1.0,
  },
  {
    id: 'seg-3',
    sectionId: 'section-1',
    sourceStart: 8,
    sourceEnd: 10,
    sourceDuration: 2,
    timelineStart: 6.5,
    timelineEnd: 8.5,
    playbackRate: 1.0,
  },
];

describe('useTTSTrack', () => {
  describe('initialization', () => {
    test('initializes with provided segments', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      expect(result.current.segments).toHaveLength(3);
      expect(result.current.segments[0].id).toBe('seg-1');
    });

    test('calculates totalDuration from last segment', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      expect(result.current.totalDuration).toBe(8.5);
    });

    test('returns audioDuration when no segments', () => {
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: [],
          audioUrl: 'test.mp3',
          audioDuration: 15,
        })
      );

      expect(result.current.totalDuration).toBe(15);
    });
  });

  describe('moveSegment', () => {
    test('moves segment to new timeline position', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      act(() => {
        result.current.moveSegment('seg-2', 4);
      });

      const movedSegment = result.current.segments.find((s) => s.id === 'seg-2');
      expect(movedSegment?.timelineStart).toBe(4);
      expect(movedSegment?.timelineEnd).toBe(7.5); // 4 + 3.5 (duration)
    });

    test('clamps negative timeline position to 0', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      act(() => {
        result.current.moveSegment('seg-1', -2);
      });

      const segment = result.current.segments.find((s) => s.id === 'seg-1');
      expect(segment?.timelineStart).toBe(0);
    });

    test('moving creates gaps between segments', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      act(() => {
        // Move second segment to create a gap
        result.current.moveSegment('seg-2', 5);
      });

      const seg1 = result.current.segments.find((s) => s.id === 'seg-1');
      const seg2 = result.current.segments.find((s) => s.id === 'seg-2');

      // Gap between seg1 (ends at 3) and seg2 (starts at 5)
      expect(seg1?.timelineEnd).toBe(3);
      expect(seg2?.timelineStart).toBe(5);
    });
  });

  describe('setSegmentSpeed', () => {
    test('changes playback speed of segment', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      act(() => {
        result.current.setSegmentSpeed('seg-1', 2.0);
      });

      const segment = result.current.segments.find((s) => s.id === 'seg-1');
      expect(segment?.playbackRate).toBe(2.0);
    });

    test('speed change adjusts timeline end (2x speed = half duration)', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      act(() => {
        // seg-1 has sourceDuration of 3s
        result.current.setSegmentSpeed('seg-1', 2.0);
      });

      const segment = result.current.segments.find((s) => s.id === 'seg-1');
      // 3s / 2.0 = 1.5s effective duration
      expect(segment?.timelineEnd).toBe(1.5);
    });

    test('speed change adjusts timeline end (0.5x speed = double duration)', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      act(() => {
        result.current.setSegmentSpeed('seg-1', 0.5);
      });

      const segment = result.current.segments.find((s) => s.id === 'seg-1');
      // 3s / 0.5 = 6s effective duration
      expect(segment?.timelineEnd).toBe(6);
    });

    test('clamps speed to valid range (0.5 - 2.0)', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      act(() => {
        result.current.setSegmentSpeed('seg-1', 0.1); // Below minimum
      });

      expect(result.current.segments.find((s) => s.id === 'seg-1')?.playbackRate).toBe(0.5);

      act(() => {
        result.current.setSegmentSpeed('seg-1', 5.0); // Above maximum
      });

      expect(result.current.segments.find((s) => s.id === 'seg-1')?.playbackRate).toBe(2.0);
    });
  });

  describe('insertGap', () => {
    test('inserts gap after segment by shifting following segments', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      act(() => {
        // Insert 2s gap after seg-1
        result.current.insertGap('seg-1', 2);
      });

      // seg-1 should be unchanged
      const seg1 = result.current.segments.find((s) => s.id === 'seg-1');
      expect(seg1?.timelineStart).toBe(0);
      expect(seg1?.timelineEnd).toBe(3);

      // seg-2 and seg-3 should be shifted by 2s
      const seg2 = result.current.segments.find((s) => s.id === 'seg-2');
      expect(seg2?.timelineStart).toBe(5); // was 3, now 5
      expect(seg2?.timelineEnd).toBe(8.5); // was 6.5, now 8.5

      const seg3 = result.current.segments.find((s) => s.id === 'seg-3');
      expect(seg3?.timelineStart).toBe(8.5); // was 6.5, now 8.5
    });

    test('does nothing if segment is last', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      const initialState = JSON.stringify(result.current.segments);

      act(() => {
        result.current.insertGap('seg-3', 2);
      });

      expect(JSON.stringify(result.current.segments)).toBe(initialState);
    });
  });

  describe('removeGap', () => {
    test('removes gap by snapping segment to previous', () => {
      // Create segments with a gap
      const segmentsWithGap: AudioSegment[] = [
        {
          id: 'seg-1',
          sectionId: 'section-1',
          sourceStart: 0,
          sourceEnd: 3,
          sourceDuration: 3,
          timelineStart: 0,
          timelineEnd: 3,
          playbackRate: 1.0,
        },
        {
          id: 'seg-2',
          sectionId: 'section-1',
          sourceStart: 3.5,
          sourceEnd: 7,
          sourceDuration: 3.5,
          timelineStart: 5, // Gap of 2s from seg-1
          timelineEnd: 8.5,
          playbackRate: 1.0,
        },
      ];

      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: segmentsWithGap,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      act(() => {
        result.current.removeGap('seg-2');
      });

      const seg2 = result.current.segments.find((s) => s.id === 'seg-2');
      expect(seg2?.timelineStart).toBe(3); // Snapped to seg-1 end
      expect(seg2?.timelineEnd).toBe(6.5);
    });

    test('does nothing if no gap exists', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      const seg2Before = result.current.segments.find((s) => s.id === 'seg-2');
      const startBefore = seg2Before?.timelineStart;

      act(() => {
        result.current.removeGap('seg-2');
      });

      const seg2After = result.current.segments.find((s) => s.id === 'seg-2');
      expect(seg2After?.timelineStart).toBe(startBefore);
    });

    test('does nothing for first segment', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      const initialState = JSON.stringify(result.current.segments);

      act(() => {
        result.current.removeGap('seg-1');
      });

      expect(JSON.stringify(result.current.segments)).toBe(initialState);
    });
  });

  describe('audioEditData', () => {
    test('provides complete export data', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      const data = result.current.audioEditData;

      expect(data.audioUrl).toBe('test.mp3');
      expect(data.audioDuration).toBe(10);
      expect(data.segments).toHaveLength(3);
      expect(data.totalDuration).toBe(8.5);
    });

    test('segments are sorted by timeline position', () => {
      const unorderedSegments: AudioSegment[] = [
        {
          id: 'seg-3',
          sectionId: 'section-1',
          sourceStart: 8,
          sourceEnd: 10,
          sourceDuration: 2,
          timelineStart: 10,
          timelineEnd: 12,
          playbackRate: 1.0,
        },
        {
          id: 'seg-1',
          sectionId: 'section-1',
          sourceStart: 0,
          sourceEnd: 3,
          sourceDuration: 3,
          timelineStart: 0,
          timelineEnd: 3,
          playbackRate: 1.0,
        },
        {
          id: 'seg-2',
          sectionId: 'section-1',
          sourceStart: 3.5,
          sourceEnd: 7,
          sourceDuration: 3.5,
          timelineStart: 5,
          timelineEnd: 8.5,
          playbackRate: 1.0,
        },
      ];

      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: unorderedSegments,
          audioUrl: 'test.mp3',
          audioDuration: 15,
        })
      );

      const sortedIds = result.current.audioEditData.segments.map((s) => s.id);
      expect(sortedIds).toEqual(['seg-1', 'seg-2', 'seg-3']);
    });
  });

  describe('resetSegments', () => {
    test('replaces all segments with new ones', () => {
      const mockSegments = createMockSegments();
      const { result } = renderHook(() =>
        useTTSTrack({
          initialSegments: mockSegments,
          audioUrl: 'test.mp3',
          audioDuration: 10,
        })
      );

      const newSegments: AudioSegment[] = [
        {
          id: 'new-seg',
          sectionId: 'section-2',
          sourceStart: 0,
          sourceEnd: 5,
          sourceDuration: 5,
          timelineStart: 0,
          timelineEnd: 5,
          playbackRate: 1.0,
        },
      ];

      act(() => {
        result.current.resetSegments(newSegments);
      });

      expect(result.current.segments).toHaveLength(1);
      expect(result.current.segments[0].id).toBe('new-seg');
    });
  });
});
