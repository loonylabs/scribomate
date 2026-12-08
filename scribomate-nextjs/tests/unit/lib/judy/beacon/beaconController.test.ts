// @vitest-environment jsdom
/**
 * BeaconController Unit Tests
 *
 * Tests for the beacon state management and lifecycle.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { beaconController } from '@/lib/judy/beacon/beaconController';
import type { BeaconEvent } from '@/lib/judy/beacon/beaconTypes';

// Mock document.querySelector
const mockElement = document.createElement('div');

describe('BeaconController', () => {
  beforeEach(() => {
    // Reset controller state
    beaconController.reset();

    // Clear all mocks
    vi.clearAllMocks();

    // Use fake timers
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('activateBeacon', () => {
    test('should activate beacon on valid target', () => {
      // Setup: Add test element to DOM
      mockElement.setAttribute('data-feature', 'test');
      document.body.appendChild(mockElement);

      // Mock querySelector to return our element
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      const event: BeaconEvent = {
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
      };

      beaconController.activateBeacon(event);

      expect(beaconController.getActiveBeacons()).toHaveLength(1);
      expect(beaconController.getActiveBeacons()[0].event).toEqual(event);
      expect(beaconController.getActiveBeacons()[0].isActive).toBe(true);

      // Cleanup
      document.body.removeChild(mockElement);
    });

    test('should not activate beacon on invalid target', () => {
      // Mock querySelector to return null (element not found)
      vi.spyOn(document, 'querySelector').mockReturnValue(null);

      const event: BeaconEvent = {
        type: 'beacon:highlight',
        target: '[data-feature="nonexistent"]',
        intensity: 'soft',
      };

      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      beaconController.activateBeacon(event);

      expect(beaconController.getActiveBeacons()).toHaveLength(0);
      expect(consoleSpy).toHaveBeenCalledWith(
        '[BeaconController] Target not found {"target":"[data-feature=\\"nonexistent\\"]"}'
      );

      consoleSpy.mockRestore();
    });

    test('should auto-deactivate beacon after duration', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      const event: BeaconEvent = {
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
        duration: 5000,
      };

      beaconController.activateBeacon(event);
      expect(beaconController.getActiveBeacons()).toHaveLength(1);

      // Advance time past duration
      vi.advanceTimersByTime(5000);

      // Beacon should be fading
      const beacons = beaconController.getActiveBeacons();
      expect(beacons[0]?.isActive).toBe(false);

      // Advance time for fade animation
      vi.advanceTimersByTime(500);

      // Beacon should be removed
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });

    test('should use default duration when not specified', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      const event: BeaconEvent = {
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
        // No duration specified - should use DEFAULT_BEACON_DURATION (3000ms)
      };

      beaconController.activateBeacon(event);
      expect(beaconController.getActiveBeacons()).toHaveLength(1);

      // Advance time just before default duration (3000ms)
      vi.advanceTimersByTime(2999);
      expect(beaconController.getActiveBeacons()[0]?.isActive).toBe(true);

      // Advance time past default duration
      vi.advanceTimersByTime(1);
      expect(beaconController.getActiveBeacons()[0]?.isActive).toBe(false);
    });
  });

  describe('deactivateBeacon', () => {
    test('should deactivate beacon immediately without fade', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      const event: BeaconEvent = {
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
      };

      beaconController.activateBeacon(event);
      expect(beaconController.getActiveBeacons()).toHaveLength(1);

      beaconController.deactivateBeacon('[data-feature="test"]', false);
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });

    test('should deactivate beacon with fade animation', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      const event: BeaconEvent = {
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
      };

      beaconController.activateBeacon(event);

      beaconController.deactivateBeacon('[data-feature="test"]', true);

      // Beacon should be marked as inactive (fading)
      expect(beaconController.getActiveBeacons()[0]?.isActive).toBe(false);

      // Advance time for fade animation (500ms)
      vi.advanceTimersByTime(500);

      // Beacon should be removed
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });

    test('should do nothing when deactivating non-existent beacon', () => {
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
      beaconController.deactivateBeacon('[data-feature="nonexistent"]');
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });
  });

  describe('deactivateAll', () => {
    test('should deactivate all active beacons', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      // Activate multiple beacons
      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target: '[data-feature="test1"]',
        intensity: 'soft',
      });
      beaconController.activateBeacon({
        type: 'beacon:help',
        target: '[data-feature="test2"]',
        intensity: 'strong',
      });
      beaconController.activateBeacon({
        type: 'beacon:celebrate',
        target: '[data-feature="test3"]',
        intensity: 'spotlight',
      });

      expect(beaconController.getActiveBeacons()).toHaveLength(3);

      beaconController.deactivateAll();

      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });
  });

  describe('subscribe', () => {
    test('should notify listeners on beacon state changes', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      const listener = vi.fn();
      beaconController.subscribe(listener);

      const event: BeaconEvent = {
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
      };

      beaconController.activateBeacon(event);

      // Listener should be called with updated beacon list
      expect(listener).toHaveBeenCalled();
      expect(listener).toHaveBeenLastCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            event,
            isActive: true,
          }),
        ])
      );
    });

    test('should return unsubscribe function', () => {
      const listener = vi.fn();
      const unsubscribe = beaconController.subscribe(listener);

      // Clear initial call
      listener.mockClear();

      unsubscribe();

      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);
      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
      });

      // Listener should not be called after unsubscribe
      expect(listener).not.toHaveBeenCalled();
    });

    test('should call listener immediately with current state on subscribe', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      // Activate a beacon first
      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
      });

      const listener = vi.fn();
      beaconController.subscribe(listener);

      // Listener should be called immediately with current state
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenLastCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            isActive: true,
          }),
        ])
      );
    });
  });

  describe('multiple beacons', () => {
    test('should support multiple active beacons simultaneously', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target: '[data-feature="nav"]',
        intensity: 'soft',
      });

      beaconController.activateBeacon({
        type: 'beacon:help',
        target: '[data-tour="input"]',
        intensity: 'spotlight',
      });

      expect(beaconController.getActiveBeacons()).toHaveLength(2);
    });

    test('should replace existing beacon with same target', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
        duration: 5000,
      });

      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'strong',
        duration: 10000,
      });

      const beacons = beaconController.getActiveBeacons();
      expect(beacons).toHaveLength(1);
      expect(beacons[0].event.intensity).toBe('strong');
    });
  });

  describe('reset', () => {
    test('should clear all beacons and listeners', () => {
      vi.spyOn(document, 'querySelector').mockReturnValue(mockElement);

      const listener = vi.fn();
      beaconController.subscribe(listener);

      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target: '[data-feature="test"]',
        intensity: 'soft',
      });

      listener.mockClear();

      beaconController.reset();

      expect(beaconController.getActiveBeacons()).toHaveLength(0);

      // After reset, listener should have been removed
      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target: '[data-feature="test2"]',
        intensity: 'soft',
      });

      // Listener should not be called after reset
      expect(listener).not.toHaveBeenCalled();
    });
  });
});
