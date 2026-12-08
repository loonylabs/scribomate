/**
 * Tests for Timeline timeUtils
 *
 * Story 1: Foundation - Testing time formatting and conversion utilities.
 */

import { describe, test, expect } from 'vitest';
import {
  formatTime,
  timeToPixels,
  pixelsToTime,
  generateRulerTicks,
  getAdaptiveIntervals,
  snapToFrame,
  clampTime,
  calculateTimelineWidth,
} from '@/components/shared/ExportStudio/TimelineEditor/utils/timeUtils';

describe('timeUtils', () => {
  describe('formatTime', () => {
    test('formats zero correctly', () => {
      expect(formatTime(0)).toBe('0:00');
    });

    test('formats seconds under a minute', () => {
      expect(formatTime(5)).toBe('0:05');
      expect(formatTime(30)).toBe('0:30');
      expect(formatTime(59)).toBe('0:59');
    });

    test('formats minutes correctly', () => {
      expect(formatTime(60)).toBe('1:00');
      expect(formatTime(65)).toBe('1:05');
      expect(formatTime(125)).toBe('2:05');
    });

    test('handles decimal seconds', () => {
      expect(formatTime(125.5)).toBe('2:05');
      expect(formatTime(125.9)).toBe('2:05');
    });

    test('shows milliseconds when requested', () => {
      expect(formatTime(1.5, true)).toBe('0:01.50');
      expect(formatTime(0, true)).toBe('0:00.00');
      expect(formatTime(65.25, true)).toBe('1:05.25');
    });
  });

  describe('timeToPixels', () => {
    test('converts time to pixels correctly', () => {
      expect(timeToPixels(2, 50)).toBe(100);
      expect(timeToPixels(0.5, 100)).toBe(50);
      expect(timeToPixels(0, 50)).toBe(0);
    });

    test('handles zero pixels per second', () => {
      expect(timeToPixels(5, 0)).toBe(0);
    });
  });

  describe('pixelsToTime', () => {
    test('converts pixels to time correctly', () => {
      expect(pixelsToTime(100, 50)).toBe(2);
      expect(pixelsToTime(50, 100)).toBe(0.5);
      expect(pixelsToTime(0, 50)).toBe(0);
    });
  });

  describe('timeToPixels / pixelsToTime round-trip', () => {
    test('round-trips correctly', () => {
      const time = 3.5;
      const pps = 75;
      expect(pixelsToTime(timeToPixels(time, pps), pps)).toBe(time);
    });

    test('round-trips for various values', () => {
      const testCases = [
        { time: 0, pps: 50 },
        { time: 10, pps: 100 },
        { time: 5.5, pps: 25 },
        { time: 100, pps: 10 },
      ];

      for (const { time, pps } of testCases) {
        const pixels = timeToPixels(time, pps);
        const roundTrip = pixelsToTime(pixels, pps);
        expect(roundTrip).toBeCloseTo(time, 10);
      }
    });
  });

  describe('generateRulerTicks', () => {
    test('generates correct number of ticks', () => {
      const ticks = generateRulerTicks(10, 50, 5, 1);
      expect(ticks.length).toBe(11); // 0-10 inclusive
    });

    test('marks major ticks correctly', () => {
      const ticks = generateRulerTicks(10, 50, 5, 1);

      // 0 and 5 and 10 should be major
      expect(ticks[0]).toEqual({ time: 0, x: 0, isMajor: true });
      expect(ticks[5]).toEqual({ time: 5, x: 250, isMajor: true });
      expect(ticks[10]).toEqual({ time: 10, x: 500, isMajor: true });
    });

    test('marks minor ticks correctly', () => {
      const ticks = generateRulerTicks(10, 50, 5, 1);

      // 1, 2, 3, 4 should be minor
      expect(ticks[1]).toEqual({ time: 1, x: 50, isMajor: false });
      expect(ticks[3]).toEqual({ time: 3, x: 150, isMajor: false });
    });

    test('calculates x positions correctly', () => {
      const ticks = generateRulerTicks(5, 100, 5, 1);

      expect(ticks[0].x).toBe(0);
      expect(ticks[1].x).toBe(100);
      expect(ticks[2].x).toBe(200);
    });

    test('handles zero duration', () => {
      const ticks = generateRulerTicks(0, 50, 5, 1);
      expect(ticks.length).toBe(1);
      expect(ticks[0]).toEqual({ time: 0, x: 0, isMajor: true });
    });
  });

  describe('getAdaptiveIntervals', () => {
    test('returns fine intervals at high zoom (>=100 px/s)', () => {
      const result = getAdaptiveIntervals(100);
      expect(result).toEqual({ majorInterval: 1, minorInterval: 0.5 });
    });

    test('returns default intervals at normal zoom (>=50 px/s)', () => {
      const result = getAdaptiveIntervals(50);
      expect(result).toEqual({ majorInterval: 5, minorInterval: 1 });
    });

    test('returns medium intervals at low zoom (>=25 px/s)', () => {
      const result = getAdaptiveIntervals(25);
      expect(result).toEqual({ majorInterval: 10, minorInterval: 2 });
    });

    test('returns coarse intervals at very low zoom (>=10 px/s)', () => {
      const result = getAdaptiveIntervals(10);
      expect(result).toEqual({ majorInterval: 30, minorInterval: 5 });
    });

    test('returns minute-level intervals at minimum zoom (<10 px/s)', () => {
      const result = getAdaptiveIntervals(5);
      expect(result).toEqual({ majorInterval: 60, minorInterval: 10 });
    });

    test('ensures minor ticks are at least ~40px apart at each threshold', () => {
      const thresholds = [
        { pps: 100, minorInterval: 0.5 },
        { pps: 50, minorInterval: 1 },
        { pps: 25, minorInterval: 2 },
        { pps: 10, minorInterval: 5 },
        { pps: 5, minorInterval: 10 },
      ];

      for (const { pps, minorInterval } of thresholds) {
        const { minorInterval: actual } = getAdaptiveIntervals(pps);
        expect(actual).toBe(minorInterval);
        const pixelsBetweenMinorTicks = pps * actual;
        expect(pixelsBetweenMinorTicks).toBeGreaterThanOrEqual(40);
      }
    });
  });

  describe('snapToFrame', () => {
    test('snaps to nearest frame at 30fps', () => {
      // Frame 30 = 1.0s
      expect(snapToFrame(1.016, 30)).toBeCloseTo(1.0, 2);

      // Frame 31 = 1.0333...s
      expect(snapToFrame(1.034, 30)).toBeCloseTo(1.033, 2);
    });

    test('snaps to exact frame boundaries', () => {
      expect(snapToFrame(1.0, 30)).toBe(1.0);
      expect(snapToFrame(2.0, 30)).toBe(2.0);
    });

    test('works at different framerates', () => {
      // 24fps
      expect(snapToFrame(1.0, 24)).toBe(1.0);

      // 60fps
      expect(snapToFrame(1.0, 60)).toBe(1.0);
    });
  });

  describe('clampTime', () => {
    test('clamps time to min boundary', () => {
      expect(clampTime(-1, 0, 10)).toBe(0);
      expect(clampTime(-100, 0, 10)).toBe(0);
    });

    test('clamps time to max boundary', () => {
      expect(clampTime(15, 0, 10)).toBe(10);
      expect(clampTime(100, 0, 10)).toBe(10);
    });

    test('returns value when within range', () => {
      expect(clampTime(5, 0, 10)).toBe(5);
      expect(clampTime(0, 0, 10)).toBe(0);
      expect(clampTime(10, 0, 10)).toBe(10);
    });
  });

  describe('calculateTimelineWidth', () => {
    test('calculates width correctly', () => {
      expect(calculateTimelineWidth(60, 50)).toBe(3000);
      expect(calculateTimelineWidth(10, 100)).toBe(1000);
      expect(calculateTimelineWidth(0, 50)).toBe(0);
    });
  });
});
