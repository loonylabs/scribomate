'use client';

import { useEffect, useRef } from 'react';
import { judyEventBus } from '@/lib/judy';

/**
 * Emits the step-sync events that drive the Whiteboard first-visit tour.
 *
 * The tour itself (`whiteboardFirstVisit` in tourDefinitions) listens for these
 * events via `tour:whiteboard:step:<name>`. Each event is emitted at most once
 * per page lifetime — if the user is not in the tour, the events are no-ops
 * (no listener is registered).
 *
 * Step mapping (see tourDefinitions.ts):
 * - `initial`               → step 1 (input)
 * - `input-focused`         → step 2 (quick actions)
 * - `input-has-content`     → step 3 (send)
 * - `message-sent`          → step 4 (readiness)
 * - `ready-to-extract-mobile` → step 5a (sidepanel toggle, mobile only)
 * - `create-story-ready`    → step 5b (create-story button, desktop direct
 *                              or after `sidepanel-opened` on mobile)
 */

const EVENT_PREFIX = 'tour:whiteboard:step:';

const READINESS_THRESHOLD = 0.3;

interface UseWhiteboardTourEventsOptions {
  /** Current readiness score (0..1) from the conversation hook */
  readinessScore: number;
  /** Number of user messages sent so far */
  userMessageCount: number;
  /** Whether the right (sidepanel) column is collapsed */
  rightCollapsed: boolean;
  /** Whether the layout is in mobile/vertical mode (exactly one panel collapsed) */
  isVertical: boolean;
}

/**
 * Page-level event emitter for the Whiteboard tour.
 *
 * Note: `input-focused` and `input-has-content` are emitted directly by
 * ConversationArea (closer to the input state) — see that component for the
 * matching emits. This hook covers the page-level state.
 */
export function useWhiteboardTourEvents({
  readinessScore,
  userMessageCount,
  rightCollapsed,
  isVertical,
}: UseWhiteboardTourEventsOptions): void {
  // Refs so we only emit each event once per page lifetime.
  const emitted = useRef({
    initial: false,
    messageSent: false,
    readyToExtractMobile: false,
    createStoryReady: false,
  });

  const emit = (name: keyof typeof emitted.current, eventName: string) => {
    if (emitted.current[name]) return;
    emitted.current[name] = true;
    judyEventBus.emitTourAction(`${EVENT_PREFIX}${eventName}`);
  };

  // 1) initial — emit on mount + on tour:syncRequest from the controller.
  // The controller emits a sync request 50ms after starting a step-sync tour
  // so the page can inform it of the current UI position.
  useEffect(() => {
    emit('initial', 'initial');

    const unsub = judyEventBus.on('tour:syncRequest', (event) => {
      if (event.feature !== 'whiteboard') return;
      // Re-emit page-level events that have already fired so a mid-tour
      // resume lands on the latest meaningful step.
      judyEventBus.emitTourAction(`${EVENT_PREFIX}initial`);
      if (emitted.current.messageSent) {
        judyEventBus.emitTourAction(`${EVENT_PREFIX}message-sent`);
      }
      if (emitted.current.readyToExtractMobile) {
        judyEventBus.emitTourAction(`${EVENT_PREFIX}ready-to-extract-mobile`);
      }
      if (emitted.current.createStoryReady) {
        judyEventBus.emitTourAction(`${EVENT_PREFIX}create-story-ready`);
      }
    });

    return unsub;
  }, []);

  // 2) message-sent
  useEffect(() => {
    if (userMessageCount >= 1) {
      emit('messageSent', 'message-sent');
    }
  }, [userMessageCount]);

  // 3) Readiness-driven step 5 splits into two paths:
  //    - Mobile + sidepanel collapsed → step 5a (sidepanel toggle)
  //    - Desktop OR mobile with panel already visible → step 5b directly
  useEffect(() => {
    if (readinessScore < READINESS_THRESHOLD) return;
    if (isVertical && rightCollapsed) {
      emit('readyToExtractMobile', 'ready-to-extract-mobile');
    } else {
      emit('createStoryReady', 'create-story-ready');
    }
  }, [readinessScore, isVertical, rightCollapsed]);

  // 4) sidepanel-opened (mobile-only path from 5a → 5b):
  //    when right panel transitions from collapsed → expanded and readiness
  //    is already past threshold, fire create-story-ready.
  const prevRightCollapsedRef = useRef(rightCollapsed);
  useEffect(() => {
    const wasCollapsed = prevRightCollapsedRef.current;
    if (wasCollapsed && !rightCollapsed && readinessScore >= READINESS_THRESHOLD) {
      emit('createStoryReady', 'create-story-ready');
    }
    prevRightCollapsedRef.current = rightCollapsed;
  }, [rightCollapsed, readinessScore]);
}
