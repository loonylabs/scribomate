// @vitest-environment jsdom
/**
 * TourController Unit Tests
 *
 * Tests the sequential tour logic for first-visit tours.
 *
 * Post-refactor (Mobile UX): all 4 tours are step-synchronized. Steps with
 * a `target` use the Show-me pattern (CTA action = `showBeacons`); steps
 * without a target use `tour:acknowledge` (drawer-close-only, tour advances
 * via the next step-sync event).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { tourController } from '@/lib/judy/tours/tourController';
import { judyEventBus } from '@/lib/judy/judyEventBus';

describe('TourController', () => {
  beforeEach(() => {
    // Reset controller and event bus before each test
    tourController.reset();
    judyEventBus.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('startTour', () => {
    it('should start a tour and show first step (after sync)', () => {
      let showEventReceived = false;
      let receivedEvent: unknown = null;

      judyEventBus.on('judy:show', (event) => {
        showEventReceived = true;
        receivedEvent = event;
      });

      tourController.startTour('whiteboardFirstVisit');
      // Whiteboard is now step-sync — the page must emit `initial` for step 1
      judyEventBus.emitTourAction('tour:whiteboard:step:initial');

      expect(showEventReceived).toBe(true);
      expect(tourController.isActive()).toBe(true);
      expect(tourController.getProgress()).toEqual({ current: 1, total: 6 });
      expect(receivedEvent).toMatchObject({
        rule: 'whiteboardFirstVisit',
        isTour: true,
        tourProgress: { current: 1, total: 6 },
      });
    });

    it('should log error for non-existent tour', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      tourController.startTour('nonExistentTour');

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Tour not found')
      );
      expect(tourController.isActive()).toBe(false);

      consoleSpy.mockRestore();
    });

    it('should cancel existing tour when starting a new one', () => {
      tourController.startTour('whiteboardFirstVisit');
      expect(tourController.getCurrentTourId()).toBe('whiteboardFirstVisit');

      tourController.startTour('bookCreatorFirstVisit');
      expect(tourController.getCurrentTourId()).toBe('bookCreatorFirstVisit');
    });
  });

  describe('skipTour', () => {
    it('should skip tour and emit judy:hide event', () => {
      let hideEventReceived = false;

      judyEventBus.on('judy:hide', () => {
        hideEventReceived = true;
      });

      tourController.startTour('whiteboardFirstVisit');
      expect(tourController.isActive()).toBe(true);

      tourController.skipTour();

      expect(hideEventReceived).toBe(true);
      expect(tourController.isActive()).toBe(false);
    });

    it('should NOT emit tour:completed when skipped', () => {
      let completedEventReceived = false;

      judyEventBus.on('tour:completed', () => {
        completedEventReceived = true;
      });

      tourController.startTour('whiteboardFirstVisit');
      tourController.skipTour();

      expect(completedEventReceived).toBe(false);
    });
  });

  describe('Show-me pattern (step with target)', () => {
    it('emits isShowMePattern=true for steps with target', () => {
      const received: Array<{ isShowMePattern?: boolean }> = [];

      judyEventBus.on('judy:show', (event) => {
        received.push(event);
      });

      tourController.startTour('whiteboardFirstVisit');
      judyEventBus.emitTourAction('tour:whiteboard:step:initial');

      expect(received[0]?.isShowMePattern).toBe(true);
    });

    it('sets CTA action to showBeacons for step with target', () => {
      const received: Array<{ message?: { cta?: { action?: string } } }> = [];

      judyEventBus.on('judy:show', (event) => {
        received.push(event);
      });

      tourController.startTour('whiteboardFirstVisit');
      judyEventBus.emitTourAction('tour:whiteboard:step:initial');

      expect(received[0]?.message?.cta?.action).toBe('showBeacons');
    });

    it('fireCurrentStepBeacon activates the step target after Show me', () => {
      tourController.startTour('whiteboardFirstVisit');
      judyEventBus.emitTourAction('tour:whiteboard:step:initial');

      // The DOM element does not exist in jsdom — the beacon controller
      // logs a warning and skips. The call itself must not throw.
      expect(() => tourController.fireCurrentStepBeacon()).not.toThrow();
    });
  });

  describe('Step-synchronized progression', () => {
    it('advances through whiteboard steps via UI events', () => {
      tourController.startTour('whiteboardFirstVisit');
      judyEventBus.emitTourAction('tour:whiteboard:step:initial');
      expect(tourController.getProgress()?.current).toBe(1);

      judyEventBus.emitTourAction('tour:whiteboard:step:input-focused');
      expect(tourController.getProgress()?.current).toBe(2);

      judyEventBus.emitTourAction('tour:whiteboard:step:input-has-content');
      expect(tourController.getProgress()?.current).toBe(3);

      judyEventBus.emitTourAction('tour:whiteboard:step:message-sent');
      expect(tourController.getProgress()?.current).toBe(4);

      // Step 5a (mobile) is optional — skipping straight to 5b is valid
      judyEventBus.emitTourAction('tour:whiteboard:step:create-story-ready');
      expect(tourController.getProgress()?.current).toBe(6);
    });

    it('does not re-show already shown steps', () => {
      const showEvents: unknown[] = [];
      judyEventBus.on('judy:show', (e) => showEvents.push(e));

      tourController.startTour('whiteboardFirstVisit');
      judyEventBus.emitTourAction('tour:whiteboard:step:initial');
      const initial = showEvents.length;

      judyEventBus.emitTourAction('tour:whiteboard:step:input-focused');
      expect(showEvents.length).toBe(initial + 1);

      // Re-emit initial — should be a no-op
      judyEventBus.emitTourAction('tour:whiteboard:step:initial');
      expect(showEvents.length).toBe(initial + 1);
    });
  });

  describe('getProgress', () => {
    it('should return null when no tour is active', () => {
      expect(tourController.getProgress()).toBe(null);
    });

    it('should return correct progress during step-sync tour (Book Creator)', () => {
      tourController.startTour('bookCreatorFirstVisit');
      judyEventBus.emitTourAction('tour:bookcreator:step:bookType', { step: 'bookType' });

      expect(tourController.getProgress()).toEqual({ current: 1, total: 10 });
    });
  });

  describe('getCurrentTourId', () => {
    it('should return null when no tour is active', () => {
      expect(tourController.getCurrentTourId()).toBe(null);
    });

    it('should return tour ID when active', () => {
      tourController.startTour('bookCreatorFirstVisit');
      expect(tourController.getCurrentTourId()).toBe('bookCreatorFirstVisit');
    });
  });

  describe('completion message', () => {
    it('emits completion message after advancing past the last step', () => {
      const showEvents: Array<{ rule?: string; isTour?: boolean }> = [];

      judyEventBus.on('judy:show', (event) => {
        showEvents.push(event);
      });

      tourController.startTour('whiteboardFirstVisit');
      // Walk through all 6 steps via step-sync events
      judyEventBus.emitTourAction('tour:whiteboard:step:initial');
      judyEventBus.emitTourAction('tour:whiteboard:step:input-focused');
      judyEventBus.emitTourAction('tour:whiteboard:step:input-has-content');
      judyEventBus.emitTourAction('tour:whiteboard:step:message-sent');
      judyEventBus.emitTourAction('tour:whiteboard:step:ready-to-extract-mobile');
      judyEventBus.emitTourAction('tour:whiteboard:step:create-story-ready');
      tourController.advanceStep();

      const lastMessage = showEvents[showEvents.length - 1];
      expect(lastMessage?.rule).toBe('whiteboardFirstVisit');
      expect(lastMessage?.isTour).toBe(false);
    });
  });

  describe('step-synchronized tours', () => {
    it('identifies all 3 tours as step-sync', () => {
      tourController.startTour('whiteboardFirstVisit');
      expect(tourController.isStepSyncTour()).toBe(true);
      tourController.reset();

      tourController.startTour('bookCreatorFirstVisit');
      expect(tourController.isStepSyncTour()).toBe(true);
      tourController.reset();

      tourController.startTour('sectionCreatorFirstVisit');
      expect(tourController.isStepSyncTour()).toBe(true);
    });

    it('emits tour:syncRequest after starting a step-sync tour', () => {
      let syncRequestReceived = false;
      let syncFeature: string | null = null;

      judyEventBus.on('tour:syncRequest', (event: { feature: string }) => {
        syncRequestReceived = true;
        syncFeature = event.feature;
      });

      tourController.startTour('bookCreatorFirstVisit');
      vi.advanceTimersByTime(100);

      expect(syncRequestReceived).toBe(true);
      expect(syncFeature).toBe('book-creator');
    });

    it('does not advance on tour:acknowledge, only hides Judy', () => {
      let hideEventCount = 0;
      judyEventBus.on('judy:hide', () => {
        hideEventCount++;
      });

      tourController.startTour('bookCreatorFirstVisit');
      judyEventBus.emitTourAction('tour:bookcreator:step:bookType', { step: 'bookType' });
      expect(tourController.getProgress()?.current).toBe(1);

      judyEventBus.emit('judy:cta', { action: 'tour:acknowledge' });

      expect(tourController.getProgress()?.current).toBe(1);
      expect(hideEventCount).toBe(1);
    });

    it('advances on UI step change events', () => {
      const showEvents: unknown[] = [];

      judyEventBus.on('judy:show', (event) => {
        showEvents.push(event);
      });

      tourController.startTour('bookCreatorFirstVisit');
      judyEventBus.emitTourAction('tour:bookcreator:step:bookType', { step: 'bookType' });
      expect(tourController.getProgress()?.current).toBe(1);
      expect(showEvents.length).toBe(1);

      judyEventBus.emitTourAction('tour:bookcreator:step:genre', { step: 'genre' });

      expect(tourController.getProgress()?.current).toBe(2);
      expect(showEvents.length).toBe(2);
    });
  });

  describe('Book Creator step-synchronized tour', () => {
    it('has 10 steps', () => {
      tourController.startTour('bookCreatorFirstVisit');
      judyEventBus.emitTourAction('tour:bookcreator:step:bookType', { step: 'bookType' });
      expect(tourController.getProgress()).toEqual({ current: 1, total: 10 });
    });

    it('advances on UI step change events', () => {
      const showEvents: unknown[] = [];
      judyEventBus.on('judy:show', (event) => showEvents.push(event));

      tourController.startTour('bookCreatorFirstVisit');
      judyEventBus.emitTourAction('tour:bookcreator:step:bookType', { step: 'bookType' });
      expect(tourController.getProgress()?.current).toBe(1);

      judyEventBus.emitTourAction('tour:bookcreator:step:genre', { step: 'genre' });
      expect(tourController.getProgress()?.current).toBe(2);

      judyEventBus.emitTourAction('tour:bookcreator:step:setting', { step: 'setting' });
      expect(tourController.getProgress()?.current).toBe(3);
    });
  });

  describe('Section Creator step-synchronized tour', () => {
    it('has 4 steps', () => {
      tourController.startTour('sectionCreatorFirstVisit');
      judyEventBus.emitTourAction('tour:sectioncreator:step:beats', { step: 'beats' });
      expect(tourController.getProgress()).toEqual({ current: 1, total: 4 });
    });

    it('completes after advancing from summary step', () => {
      let completedEventReceived = false;
      judyEventBus.on('tour:completed', () => {
        completedEventReceived = true;
      });

      tourController.startTour('sectionCreatorFirstVisit');
      judyEventBus.emitTourAction('tour:sectioncreator:step:summary', { step: 'summary' });
      expect(tourController.getProgress()?.current).toBe(4);

      tourController.advanceStep();

      expect(completedEventReceived).toBe(true);
      expect(tourController.isActive()).toBe(false);
    });
  });
});
