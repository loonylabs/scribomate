// @vitest-environment jsdom
/**
 * Beacon System Integration Tests
 *
 * Tests the integration between:
 * - JudyEngine (rule triggering)
 * - BeaconController (state management)
 * - JudyBeaconBridge (rule-to-beacon mapping)
 * - JudyEventBus (event communication)
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { beaconController } from '@/lib/judy/beacon/beaconController';
import {
  getBeaconsForRule,
  activateBeaconsForRule,
  deactivateBeaconsForRule,
  initializeBeaconBridge,
} from '@/lib/judy/beacon/judyBeaconBridge';
import { judyEventBus } from '@/lib/judy/judyEventBus';
import { JUDY_RULES } from '@/lib/judy/judyRules';
import type { BeaconEvent } from '@/lib/judy/beacon/beaconTypes';

// Mock DOM elements
const createMockElement = (selector: string): Element => {
  const el = document.createElement('div');
  const attr = selector.match(/\[([^\]]+)\]/)?.[1];
  if (attr) {
    const [name, value] = attr.split('=');
    el.setAttribute(name, value?.replace(/"/g, '') || '');
  }
  document.body.appendChild(el);
  return el;
};

describe('Beacon System Integration', () => {
  let mockElements: Element[] = [];
  let cleanupBridge: (() => void) | null = null;

  beforeEach(() => {
    // Reset all state
    beaconController.reset();
    vi.useFakeTimers();

    // Create mock elements for beacon targets
    mockElements = [
      createMockElement('[data-feature="whiteboard"]'),
      createMockElement('[data-tour="whiteboard-quick-actions"]'),
      createMockElement('[data-tour="whiteboard-input"]'),
      createMockElement('[data-feature="extracted-entities"]'),
      createMockElement('[data-tour="bookcreator-input"]'),
    ];

    // Initialize beacon bridge
    cleanupBridge = initializeBeaconBridge();
  });

  afterEach(() => {
    // Cleanup
    if (cleanupBridge) cleanupBridge();
    mockElements.forEach((el) => el.remove());
    mockElements = [];
    vi.useRealTimers();
  });

  describe('Rule-to-Beacon Mapping', () => {
    test('whiteboardStuckDetection rule should have one beacon (Quick Actions only)', () => {
      const beacons = getBeaconsForRule('whiteboardStuckDetection');

      // Only Quick Actions beacon - input beacon was removed to avoid overlap
      expect(beacons).toHaveLength(1);
      expect(beacons[0].target).toBe('[data-tour="whiteboard-quick-actions"]');
      expect(beacons[0].intensity).toBe('strong');
    });

    test('whiteboardCompletion rule should have celebrate beacon', () => {
      const beacons = getBeaconsForRule('whiteboardCompletion');

      expect(beacons).toHaveLength(1);
      expect(beacons[0]).toMatchObject({
        type: 'beacon:celebrate',
        target: '[data-feature="extracted-entities"]',
        intensity: 'spotlight',
      });
    });

    test('errorEmptyInput rule should have help beacon', () => {
      const beacons = getBeaconsForRule('errorEmptyInput');

      expect(beacons).toHaveLength(1);
      expect(beacons[0].type).toBe('beacon:help');
      expect(beacons[0].intensity).toBe('spotlight');
    });

    test('unknown rule should return empty array', () => {
      const beacons = getBeaconsForRule('nonExistentRule');
      expect(beacons).toHaveLength(0);
    });
  });

  describe('Beacon Activation via Bridge', () => {
    test('activateBeaconsForRule should activate beacons on controller', () => {
      activateBeaconsForRule('whiteboardCompletion');

      const activeBeacons = beaconController.getActiveBeacons();
      expect(activeBeacons).toHaveLength(1);
      expect(activeBeacons[0].event.target).toBe('[data-feature="extracted-entities"]');
      expect(activeBeacons[0].isActive).toBe(true);
    });

    test('activateBeaconsForRule should activate beacon for stuck detection', () => {
      activateBeaconsForRule('whiteboardStuckDetection');

      const activeBeacons = beaconController.getActiveBeacons();
      // Only Quick Actions beacon (input beacon removed to avoid overlap)
      expect(activeBeacons).toHaveLength(1);
      expect(activeBeacons[0].event.target).toBe('[data-tour="whiteboard-quick-actions"]');
    });

    test('deactivateBeaconsForRule should deactivate beacons', () => {
      activateBeaconsForRule('whiteboardCompletion');
      expect(beaconController.getActiveBeacons()).toHaveLength(1);

      deactivateBeaconsForRule('whiteboardCompletion');

      // Should be fading (isActive = false)
      const beacons = beaconController.getActiveBeacons();
      expect(beacons[0]?.isActive).toBe(false);

      // After fade duration, should be removed
      vi.advanceTimersByTime(500);
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });
  });

  describe('Event Bus Integration', () => {
    test('judy:hide event should deactivate all beacons', () => {
      // Activate some beacons
      activateBeaconsForRule('whiteboardStuckDetection');
      expect(beaconController.getActiveBeacons()).toHaveLength(1);

      // Emit judy:hide
      judyEventBus.emit('judy:hide', {});

      // All beacons should be deactivated
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });

    test('judy:dismiss event should deactivate all beacons', () => {
      // Activate some beacons
      activateBeaconsForRule('whiteboardCompletion');
      expect(beaconController.getActiveBeacons()).toHaveLength(1);

      // Emit judy:dismiss
      judyEventBus.emit('judy:dismiss', { ruleId: 'whiteboardCompletion' });

      // All beacons should be deactivated
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });
  });

  describe('Judy Rules with Beacons', () => {
    test('advanced rules should have beacons defined', () => {
      const rulesWithBeacons = JUDY_RULES.filter((rule) => rule.beacons && rule.beacons.length > 0);

      // Should have at least 4 rules with beacons
      expect(rulesWithBeacons.length).toBeGreaterThanOrEqual(4);

      const stuckRule = JUDY_RULES.find((r) => r.id === 'whiteboardStuckDetection');
      expect(stuckRule?.beacons).toBeDefined();
      // Only 1 beacon now (Quick Actions only, input beacon removed)
      expect(stuckRule?.beacons?.length).toBe(1);
    });

    test('whiteboardStuckDetection rule should have correct frequency', () => {
      const rule = JUDY_RULES.find((r) => r.id === 'whiteboardStuckDetection');

      expect(rule).toBeDefined();
      expect(rule?.trigger).toBe('inactivity');
      expect(rule?.frequency).toBe(1); // Once per session
    });

    test('whiteboardStuckDetection rule should have inactivity trigger', () => {
      const rule = JUDY_RULES.find((r) => r.id === 'whiteboardStuckDetection');

      expect(rule).toBeDefined();
      expect(rule?.trigger).toBe('inactivity');

      // Test condition
      const shouldTrigger = rule?.condition({
        userId: 'test',
        feature: 'whiteboard',
        messageCount: 0,
        isFirstLogin: false,
        isFirstVisit: false,
        currentInput: '',
        inactivitySeconds: 30,
      });
      expect(shouldTrigger).toBe(true);

      // Should not trigger with text input
      const shouldNotTrigger = rule?.condition({
        userId: 'test',
        feature: 'whiteboard',
        messageCount: 0,
        isFirstLogin: false,
        isFirstVisit: false,
        currentInput: 'some text',
        inactivitySeconds: 30,
      });
      expect(shouldNotTrigger).toBe(false);
    });

    test('sectionCreatorFirstVisit rule should trigger on section-creator first visit', () => {
      const rule = JUDY_RULES.find((r) => r.id === 'sectionCreatorFirstVisit');

      expect(rule).toBeDefined();
      expect(rule?.trigger).toBe('pageVisit');
      expect(rule?.isTour).toBe(true);

      // Test condition - should trigger on first visit
      const shouldTrigger = rule?.condition({
        userId: 'test',
        feature: 'section-creator',
        messageCount: 0,
        isFirstLogin: false,
        isFirstVisit: true,
        currentInput: '',
      });
      expect(shouldTrigger).toBe(true);

      // Should not trigger on subsequent visits
      const shouldNotTrigger = rule?.condition({
        userId: 'test',
        feature: 'section-creator',
        messageCount: 0,
        isFirstLogin: false,
        isFirstVisit: false,
        currentInput: '',
      });
      expect(shouldNotTrigger).toBe(false);
    });
  });

  describe('Beacon Lifecycle', () => {
    test('beacons should auto-deactivate after duration', () => {
      activateBeaconsForRule('whiteboardCompletion');

      const beacons = beaconController.getActiveBeacons();
      expect(beacons).toHaveLength(1);

      // Duration for whiteboardCompletion is now 3000ms (Show-me-pattern default)
      vi.advanceTimersByTime(3000);

      // Should be fading
      expect(beaconController.getActiveBeacons()[0]?.isActive).toBe(false);

      // After fade (500ms), should be removed
      vi.advanceTimersByTime(500);
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });

    test('multiple beacons should deactivate independently', () => {
      // Both rules use the 3000ms Show-me-pattern default duration now.
      // We stagger activations so they don't expire on the same tick.
      activateBeaconsForRule('whiteboardStuckDetection');
      vi.advanceTimersByTime(1000);
      activateBeaconsForRule('whiteboardCompletion');

      expect(beaconController.getActiveBeacons()).toHaveLength(2);

      // 2000ms later → whiteboardStuckDetection (started at t=0, 3000ms) expires
      vi.advanceTimersByTime(2000);

      const beaconsAfter3s = beaconController.getActiveBeacons();
      const stuckBeacon = beaconsAfter3s.find((b) =>
        b.event.target.includes('whiteboard-quick-actions')
      );
      const completionBeacon = beaconsAfter3s.find((b) =>
        b.event.target.includes('extracted-entities')
      );

      expect(stuckBeacon?.isActive).toBe(false); // Fading
      expect(completionBeacon?.isActive).toBe(true); // Still active

      // After fade, whiteboardStuckDetection removed
      vi.advanceTimersByTime(500);
      expect(beaconController.getActiveBeacons()).toHaveLength(1);

      // Remaining 500ms until whiteboardCompletion's 3000ms is up
      vi.advanceTimersByTime(500);

      expect(beaconController.getActiveBeacons()[0]?.isActive).toBe(false);

      // Final cleanup
      vi.advanceTimersByTime(500);
      expect(beaconController.getActiveBeacons()).toHaveLength(0);
    });
  });

  describe('Error Handling', () => {
    test('should handle missing DOM elements gracefully', () => {
      // Remove all mock elements
      mockElements.forEach((el) => el.remove());
      mockElements = [];

      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // Try to activate beacon for a non-existent element
      // Use beaconController directly since activateBeaconsForRule checks for element existence
      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target: '[data-feature="nonexistent"]',
        intensity: 'soft',
      });

      expect(beaconController.getActiveBeacons()).toHaveLength(0);
      expect(consoleSpy).toHaveBeenCalledWith(
        '[BeaconController] Target not found {"target":"[data-feature=\\"nonexistent\\"]"}'
      );

      consoleSpy.mockRestore();
    });

    test('should handle partial DOM matches', () => {
      // Remove only the whiteboard element
      const whiteboardEl = mockElements.find((el) =>
        el.getAttribute('data-feature') === 'whiteboard'
      );
      if (whiteboardEl) {
        whiteboardEl.remove();
        mockElements = mockElements.filter((el) => el !== whiteboardEl);
      }

      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // whiteboardStuckDetection should still activate for available elements
      activateBeaconsForRule('whiteboardStuckDetection');

      // Should have 1 beacon (only quick-actions, input beacon removed)
      expect(beaconController.getActiveBeacons()).toHaveLength(1);

      consoleSpy.mockRestore();
    });
  });
});
