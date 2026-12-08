'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useToastContext } from '@/lib/contexts/ToastContext';

const NUDGE_THRESHOLD = 0.45;
const NUDGE_INTERVAL = 3;

export interface UseWhiteboardNudgeOptions {
  readinessScore: number;
  rightCollapsed: boolean;
  leftCollapsed: boolean;
  userMessageCount: number;
  swapPanels: () => void;
}

export interface UseWhiteboardNudgeResult {
  nudgeActive: boolean;
}

/**
 * Drives the mobile panel-switch nudge in the Whiteboard conversation.
 *
 * Once readiness crosses 45% the swap-button in FloatingMenu starts pulsing
 * and a toast fires. When the user opens the right panel the nudge pauses;
 * after NUDGE_INTERVAL more messages it reactivates.
 *
 * Only active in vertical/mobile mode (exactly one panel collapsed).
 */
export function useWhiteboardNudge({
  readinessScore,
  rightCollapsed,
  leftCollapsed,
  userMessageCount,
  swapPanels,
}: UseWhiteboardNudgeOptions): UseWhiteboardNudgeResult {
  const { t } = useTranslation();
  const { showToast } = useToastContext();

  // Message count when readiness first crossed the threshold (latched, never reset)
  const [thresholdReachedAt, setThresholdReachedAt] = useState<number | null>(null);
  // Message count when user last opened the right panel (after threshold)
  const [lastPanelVisitAt, setLastPanelVisitAt] = useState<number | null>(null);

  const prevReadinessRef = useRef(readinessScore);
  const prevRightCollapsedRef = useRef(rightCollapsed);
  const prevNudgeActiveRef = useRef(false);
  const lastToastCountRef = useRef<number | null>(null);

  // Latch the first threshold crossing
  useEffect(() => {
    if (
      thresholdReachedAt === null &&
      prevReadinessRef.current < NUDGE_THRESHOLD &&
      readinessScore >= NUDGE_THRESHOLD
    ) {
      setThresholdReachedAt(userMessageCount);
    }
    prevReadinessRef.current = readinessScore;
  }, [readinessScore, userMessageCount, thresholdReachedAt]);

  // Track right panel visits: right panel collapsed → expanded
  useEffect(() => {
    if (thresholdReachedAt !== null && prevRightCollapsedRef.current && !rightCollapsed) {
      setLastPanelVisitAt(userMessageCount);
    }
    prevRightCollapsedRef.current = rightCollapsed;
  }, [rightCollapsed, userMessageCount, thresholdReachedAt]);

  // isVertical = exactly one panel is collapsed (mobile / single-panel mode)
  const isVertical = leftCollapsed !== rightCollapsed;

  // Nudge is active when the user is above threshold, on mobile, viewing the left
  // panel, and either hasn't visited the right panel yet or hasn't sent enough
  // messages since the last visit to warrant a re-nudge.
  const nudgeActive = useMemo(() => {
    if (thresholdReachedAt === null) return false;
    if (readinessScore < NUDGE_THRESHOLD) return false;
    if (!isVertical || !rightCollapsed) return false;
    if (lastPanelVisitAt === null) return true;
    return (userMessageCount - lastPanelVisitAt) >= NUDGE_INTERVAL;
  }, [thresholdReachedAt, readinessScore, isVertical, rightCollapsed, lastPanelVisitAt, userMessageCount]);

  // Fire a toast when nudge first becomes active and every NUDGE_INTERVAL messages after.
  useEffect(() => {
    if (!nudgeActive) {
      prevNudgeActiveRef.current = false;
      return;
    }

    const justBecameActive = !prevNudgeActiveRef.current;
    prevNudgeActiveRef.current = true;

    const baseline = lastPanelVisitAt ?? thresholdReachedAt!;
    const messagesSince = userMessageCount - baseline;
    const isIntervalHit = messagesSince > 0 && messagesSince % NUDGE_INTERVAL === 0;

    if ((justBecameActive || isIntervalHit) && lastToastCountRef.current !== userMessageCount) {
      lastToastCountRef.current = userMessageCount;
      showToast({
        type: 'info',
        message: t('whiteboard.nudge.message', 'Deine Story-Ideen nehmen Form an'),
        action: {
          label: t('whiteboard.nudge.action', 'Story-Panel öffnen'),
          onPress: swapPanels,
        },
        duration: 10000,
      });
    }
  }, [nudgeActive, userMessageCount, lastPanelVisitAt, thresholdReachedAt, swapPanels, showToast, t]);

  return { nudgeActive };
}
