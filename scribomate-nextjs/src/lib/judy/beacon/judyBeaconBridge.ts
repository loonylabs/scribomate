/**
 * Judy-Beacon Bridge
 *
 * Synchronizes Judy rules with beacon activation.
 * Maps rule IDs to their associated beacons and handles
 * activation/deactivation through the event bus.
 */

import type { BeaconEvent } from './beaconTypes';
import { beaconController } from './beaconController';
import { judyEventBus } from '../judyEventBus';
import { getJudyRule } from '../judyRules';

// ============================================================================
// Public API
// ============================================================================

/**
 * Get beacons for a specific Judy rule.
 * Single source of truth = `rule.beacons[]` in judyRules.ts.
 */
export function getBeaconsForRule(ruleId: string): BeaconEvent[] {
  return getJudyRule(ruleId)?.beacons ?? [];
}

/**
 * Activate a single beacon directly from an event, WITHOUT a Judy rule.
 *
 * Used by the reactive Mira FAQ where a question points at a UI element. Does an
 * existence check first so a missing/conditional target (e.g. lock-pills that
 * only exist for a locked pitch) is a silent no-op rather than a warn-spamming
 * dead beacon. Scrolling the target into view is the caller's concern (mirrors
 * the existing `showBeacons` handler in JudyContext).
 */
export function activateBeaconEvent(event: BeaconEvent): void {
  if (document.querySelector(event.target)) {
    beaconController.activateBeacon(event);
  }
}

/**
 * Activate all beacons for a rule
 */
export function activateBeaconsForRule(ruleId: string): void {
  const beacons = getBeaconsForRule(ruleId);

  beacons.forEach((beacon) => {
    // Handle comma-separated selectors (e.g., for error state)
    const selectors = beacon.target.split(',').map((s) => s.trim());

    selectors.forEach((selector) => {
      // Check if element exists before activating
      const element = document.querySelector(selector);
      if (element) {
        beaconController.activateBeacon({
          ...beacon,
          target: selector,
        });
      }
    });
  });
}

/**
 * Deactivate all beacons for a rule
 */
export function deactivateBeaconsForRule(ruleId: string): void {
  const beacons = getBeaconsForRule(ruleId);

  beacons.forEach((beacon) => {
    const selectors = beacon.target.split(',').map((s) => s.trim());

    selectors.forEach((selector) => {
      beaconController.deactivateBeacon(selector, true);
    });
  });
}

// ============================================================================
// Event Bus Integration
// ============================================================================

/**
 * Initialize bridge - connects event bus to beacon controller
 * Call this once when the app initializes
 */
export function initializeBeaconBridge(): () => void {
  // Deactivate all beacons when Judy is hidden
  const unsubscribeHide = judyEventBus.on('judy:hide', () => {
    beaconController.deactivateAll();
  });

  // Deactivate all beacons when Judy is dismissed
  const unsubscribeDismiss = judyEventBus.on('judy:dismiss', () => {
    beaconController.deactivateAll();
  });

  // Return cleanup function
  return () => {
    unsubscribeHide();
    unsubscribeDismiss();
  };
}
