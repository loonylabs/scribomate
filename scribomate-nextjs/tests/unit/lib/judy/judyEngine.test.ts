// @vitest-environment jsdom
/**
 * JudyEngine Unit Tests
 *
 * Tests the rule evaluation and triggering logic.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { JudyEngine, judyEngine } from '@/lib/judy/judyEngine';
import { judyEventBus } from '@/lib/judy/judyEventBus';
import type { JudyUserState } from '@/lib/judy/judyTypes';

// Mock the service module
vi.mock('@/lib/judy/judyService', () => ({
  getCacheEntry: vi.fn(),
  incrementCacheEntry: vi.fn().mockResolvedValue(undefined),
  createInteraction: vi.fn().mockResolvedValue(undefined),
}));

// Mock the beacon module
vi.mock('@/lib/judy/beacon', () => ({
  activateBeaconsForRule: vi.fn(),
}));

// Mock the tour controller
vi.mock('@/lib/judy/tours', () => ({
  tourController: {
    startTour: vi.fn(),
    isActive: vi.fn().mockReturnValue(false),
  },
}));

import { getCacheEntry } from '@/lib/judy/judyService';

describe('JudyEngine', () => {
  let engine: JudyEngine;

  // Default user state for testing
  const createState = (overrides: Partial<JudyUserState> = {}): JudyUserState => ({
    userId: 'test-user-123',
    feature: 'whiteboard',
    messageCount: 0,
    isFirstLogin: false,
    isFirstVisit: false,
    currentInput: '',
    ...overrides,
  });

  beforeEach(() => {
    // Create fresh engine instance for each test
    engine = new JudyEngine();
    judyEventBus.clear();
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ============================================================================
  // Rule Matching Tests
  // ============================================================================

  describe('shouldShowJudy', () => {
    describe('Welcome Rule (firstLogin)', () => {
      it('should return welcome rule when isFirstLogin is true', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({ isFirstLogin: true });
        const rule = await engine.shouldShowJudy(state);

        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('welcome');
      });

      it('should not return welcome rule when isFirstLogin is false', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({ isFirstLogin: false });
        const rule = await engine.shouldShowJudy(state);

        // Might return another rule, but not welcome
        if (rule) {
          expect(rule.id).not.toBe('welcome');
        }
      });

      it('should not return welcome rule if already triggered (frequency: once)', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue({
          user_id: 'test-user-123',
          rule_id: 'welcome',
          call_count: 1,
          last_triggered_at: new Date().toISOString(),
        });

        const state = createState({ isFirstLogin: true });
        const rule = await engine.shouldShowJudy(state);

        // Should not return welcome since it was already triggered
        if (rule) {
          expect(rule.id).not.toBe('welcome');
        }
      });
    });

    describe('Model Selector Explanation Rule (messageCount)', () => {
      it('should return modelSelectorExplain when messageCount is 10', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'whiteboard',
          messageCount: 10,
        });
        const rule = await engine.shouldShowJudy(state);

        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('modelSelectorExplain');
      });

      it('should not trigger when messageCount is not exactly 10', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'whiteboard',
          messageCount: 9,
        });
        const rule = await engine.shouldShowJudy(state);

        if (rule) {
          expect(rule.id).not.toBe('modelSelectorExplain');
        }
      });

      it('should work for book-creator feature', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'book-creator',
          messageCount: 10,
        });
        const rule = await engine.shouldShowJudy(state);

        expect(rule?.id).toBe('modelSelectorExplain');
      });

      it('should work for section-creator feature', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'section-creator',
          messageCount: 10,
        });
        const rule = await engine.shouldShowJudy(state);

        expect(rule?.id).toBe('modelSelectorExplain');
      });
    });

    describe('Error Empty Input Rule', () => {
      it('should return errorEmptyInput when input is empty', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'whiteboard',
          currentInput: '',
        });
        const rule = await engine.shouldShowJudy(state);

        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('errorEmptyInput');
      });

      it('should return errorEmptyInput when input is only whitespace', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'whiteboard',
          currentInput: '   ',
        });
        const rule = await engine.shouldShowJudy(state);

        expect(rule?.id).toBe('errorEmptyInput');
      });

      it('should trigger multiple times (frequency: always)', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue({
          user_id: 'test-user-123',
          rule_id: 'errorEmptyInput',
          call_count: 5, // Already triggered 5 times
          last_triggered_at: new Date().toISOString(),
        });

        // Reset session to allow retriggering
        engine.resetSession();

        const state = createState({
          feature: 'whiteboard',
          currentInput: '',
        });
        const rule = await engine.shouldShowJudy(state);

        // Should still trigger because frequency is 'always'
        expect(rule?.id).toBe('errorEmptyInput');
      });
    });

    describe('Session Deduplication', () => {
      it('should not return same rule twice in same session', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        // Use errorEmptyInput which has no delay (delay: 0)
        const state = createState({ currentInput: '', feature: 'whiteboard' });

        // First call
        const rule1 = await engine.shouldShowJudy(state);
        expect(rule1?.id).toBe('errorEmptyInput');

        // Trigger the rule to mark it as triggered in session
        await engine.triggerRule('test-user-123', rule1!, {});

        // Second call should skip the errorEmptyInput rule (despite frequency: always)
        // because it was already triggered in this session
        const rule2 = await engine.shouldShowJudy(state);

        if (rule2) {
          expect(rule2.id).not.toBe('errorEmptyInput');
        }
      });

      it('should allow same rule after session reset', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({ currentInput: '' });

        // First call
        const rule1 = await engine.shouldShowJudy(state);
        expect(rule1?.id).toBe('errorEmptyInput');

        // Trigger and reset
        await engine.triggerRule('test-user-123', rule1!, {});
        engine.resetSession();

        // Should be able to get the rule again
        const rule2 = await engine.shouldShowJudy(state);
        expect(rule2?.id).toBe('errorEmptyInput');
      });
    });
  });

  // ============================================================================
  // Rule Triggering Tests
  // ============================================================================

  describe('triggerRule', () => {
    it('should emit judy:show event for regular rules', async () => {
      vi.mocked(getCacheEntry).mockResolvedValue(null);

      let showEventReceived = false;
      let receivedEvent: unknown = null;

      judyEventBus.on('judy:show', (event) => {
        showEventReceived = true;
        receivedEvent = event;
      });

      const state = createState({ currentInput: '' });
      const rule = await engine.shouldShowJudy(state);

      expect(rule).not.toBeNull();
      await engine.triggerRule('test-user-123', rule!, { feature: 'whiteboard' });

      expect(showEventReceived).toBe(true);
      expect(receivedEvent).toMatchObject({
        rule: 'errorEmptyInput',
        message: expect.objectContaining({
          title: expect.any(String),
          content: expect.any(String),
        }),
      });
    });

    it('should respect delay before showing', async () => {
      vi.mocked(getCacheEntry).mockResolvedValue(null);

      let showEventReceived = false;

      judyEventBus.on('judy:show', () => {
        showEventReceived = true;
      });

      const state = createState({ isFirstLogin: true });
      const rule = await engine.shouldShowJudy(state);

      expect(rule?.delay).toBe(500); // Welcome rule has 500ms delay

      // Start triggering (don't await)
      const triggerPromise = engine.triggerRule('test-user-123', rule!, {});

      // Immediately after, event should not be received
      expect(showEventReceived).toBe(false);

      // Advance timers
      await vi.advanceTimersByTimeAsync(600);
      await triggerPromise;

      expect(showEventReceived).toBe(true);
    });

    it('should mark rule as triggered in session', async () => {
      vi.mocked(getCacheEntry).mockResolvedValue(null);

      const state = createState({ currentInput: '' });
      const rule = await engine.shouldShowJudy(state);

      await engine.triggerRule('test-user-123', rule!, {});

      // Try to get the same rule again
      const rule2 = await engine.shouldShowJudy(state);

      // Should not return the same rule
      if (rule2) {
        expect(rule2.id).not.toBe(rule?.id);
      }
    });
  });

  // ============================================================================
  // Frequency Limit Tests
  // ============================================================================

  describe('Frequency Limiting', () => {
    it('should allow "always" frequency rules regardless of call_count', async () => {
      vi.mocked(getCacheEntry).mockResolvedValue({
        user_id: 'test-user-123',
        rule_id: 'errorEmptyInput',
        call_count: 100,
        last_triggered_at: new Date().toISOString(),
      });

      engine.resetSession();

      const state = createState({ currentInput: '' });
      const rule = await engine.shouldShowJudy(state);

      expect(rule?.id).toBe('errorEmptyInput');
    });

    it('should block "once" frequency rules after first trigger', async () => {
      vi.mocked(getCacheEntry).mockResolvedValue({
        user_id: 'test-user-123',
        rule_id: 'welcome',
        call_count: 1,
        last_triggered_at: new Date().toISOString(),
      });

      engine.resetSession();

      const state = createState({ isFirstLogin: true });
      const rule = await engine.shouldShowJudy(state);

      // Welcome is "once" and already triggered
      if (rule) {
        expect(rule.id).not.toBe('welcome');
      }
    });

    it('should allow numeric frequency rules up to N times', async () => {
      // whiteboardStuckDetection has frequency: 1
      vi.mocked(getCacheEntry).mockResolvedValue({
        user_id: 'test-user-123',
        rule_id: 'whiteboardStuckDetection',
        call_count: 0, // Not yet triggered
        last_triggered_at: undefined,
      });

      engine.resetSession();

      const state = createState({
        feature: 'whiteboard',
        currentInput: '',
        inactivitySeconds: 30,
        trigger: 'inactivity',
      });
      const rule = await engine.shouldShowJudy(state);

      expect(rule?.id).toBe('whiteboardStuckDetection');
    });

    it('should block numeric frequency rules after N triggers', async () => {
      // whiteboardStuckDetection has frequency: 1
      vi.mocked(getCacheEntry).mockResolvedValue({
        user_id: 'test-user-123',
        rule_id: 'whiteboardStuckDetection',
        call_count: 1, // Already triggered once
        last_triggered_at: new Date().toISOString(),
      });

      engine.resetSession();

      const state = createState({
        feature: 'whiteboard',
        currentInput: '',
        inactivitySeconds: 30,
        trigger: 'inactivity',
      });
      const rule = await engine.shouldShowJudy(state);

      if (rule) {
        expect(rule.id).not.toBe('whiteboardStuckDetection');
      }
    });
  });

  // ============================================================================
  // Trigger Filtering Tests (BUG-04 Fix)
  // ============================================================================

  describe('Trigger Filtering', () => {
    describe('when trigger is specified in state', () => {
      it('should only match rules with the same trigger type', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        // State with pageVisit trigger - should match tour rules, not error rules
        const state = createState({
          feature: 'whiteboard',
          isFirstVisit: true,
          currentInput: '', // Empty input would normally match errorEmptyInput
          trigger: 'pageVisit',
        });

        const rule = await engine.shouldShowJudy(state);

        // Should match whiteboardFirstVisit (pageVisit trigger), not errorEmptyInput (error trigger)
        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('whiteboardFirstVisit');
        expect(rule?.trigger).toBe('pageVisit');
      });

      it('should match error trigger for errorEmptyInput rule', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'whiteboard',
          currentInput: '',
          trigger: 'error',
        });

        const rule = await engine.shouldShowJudy(state);

        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('errorEmptyInput');
      });

      it('should match inactivity trigger for stuck detection rule', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'whiteboard',
          currentInput: '',
          inactivitySeconds: 30,
          trigger: 'inactivity',
        });

        const rule = await engine.shouldShowJudy(state);

        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('whiteboardStuckDetection');
      });

      it('should match completion trigger for whiteboardCompletion rule', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'whiteboard',
          lastEvent: 'entities:extracted',
          trigger: 'completion',
        });

        const rule = await engine.shouldShowJudy(state);

        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('whiteboardCompletion');
      });

      it('should match completion trigger for whiteboardCompletion rule (entities:extracted)', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'whiteboard',
          lastEvent: 'entities:extracted',
          trigger: 'completion',
        });

        const rule = await engine.shouldShowJudy(state);

        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('whiteboardCompletion');
      });

      it('should match messageCount trigger for modelSelectorExplain rule', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          feature: 'whiteboard',
          messageCount: 10,
          trigger: 'messageCount',
        });

        const rule = await engine.shouldShowJudy(state);

        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('modelSelectorExplain');
      });

      it('should match firstLogin trigger for welcome rule', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        const state = createState({
          isFirstLogin: true,
          trigger: 'firstLogin',
        });

        const rule = await engine.shouldShowJudy(state);

        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('welcome');
      });

      it('should NOT match error rules when using pageVisit trigger', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        // This is the key fix for BUG-04: pageVisit should NOT trigger errorEmptyInput
        const state = createState({
          feature: 'whiteboard',
          isFirstVisit: true,
          currentInput: '', // Empty - but trigger is pageVisit, not error
          trigger: 'pageVisit',
        });

        const rule = await engine.shouldShowJudy(state);

        // Should NOT be errorEmptyInput even though currentInput is empty
        if (rule) {
          expect(rule.id).not.toBe('errorEmptyInput');
        }
      });

      it('should return null if no rules match the specified trigger', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        // Use a trigger that has no matching rules in current state
        const state = createState({
          feature: 'whiteboard',
          trigger: 'manual', // No manual rules should match with these conditions
        });

        const rule = await engine.shouldShowJudy(state);

        expect(rule).toBeNull();
      });
    });

    describe('when trigger is NOT specified (legacy behavior)', () => {
      it('should evaluate all rules regardless of trigger type', async () => {
        vi.mocked(getCacheEntry).mockResolvedValue(null);

        // No trigger specified - legacy behavior evaluates all rules
        const state = createState({
          feature: 'whiteboard',
          currentInput: '',
          // No trigger property
        });

        const rule = await engine.shouldShowJudy(state);

        // Should match first matching rule (errorEmptyInput matches because currentInput is empty)
        expect(rule).not.toBeNull();
        expect(rule?.id).toBe('errorEmptyInput');
      });
    });
  });

  // ============================================================================
  // Singleton Instance Tests
  // ============================================================================

  describe('Singleton', () => {
    it('should export a singleton instance', () => {
      expect(judyEngine).toBeDefined();
      expect(judyEngine).toBeInstanceOf(JudyEngine);
    });
  });
});
