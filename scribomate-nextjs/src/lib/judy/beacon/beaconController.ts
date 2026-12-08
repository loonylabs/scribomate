/**
 * Beacon Controller
 *
 * Manages active beacons - visual highlighting effects that synchronize
 * with Judy messages to draw attention to specific UI elements.
 *
 * Features:
 * - Activate/deactivate beacons by CSS selector
 * - Auto-remove after duration
 * - Graceful fade-out animation
 * - Subscribe to beacon state changes
 * - Deactivate all beacons when Judy is hidden
 */

import type {
  BeaconEvent,
  BeaconState,
  BeaconActivatePayload,
  BeaconDeactivatePayload,
} from './beaconTypes';
import { DEFAULT_BEACON_DURATION, BEACON_FADE_DURATION } from './beaconTypes';
import { logger } from '@/lib/logging';

type BeaconListener = (beacons: BeaconState[]) => void;

class BeaconController {
  private activeBeacons: Map<string, BeaconState> = new Map();
  private listeners: Set<BeaconListener> = new Set();
  private timeouts: Map<string, NodeJS.Timeout> = new Map();

  /**
   * Activate a beacon on a target element
   */
  activateBeacon(event: BeaconActivatePayload): void {
    const id = `${event.type}:${event.target}`;

    // Find target element
    const element = document.querySelector(event.target);
    if (!element) {
      logger.warn('Target not found', { context: 'BeaconController', metadata: { target: event.target } });
      return;
    }

    // Clear any existing timeout for this beacon
    const existingTimeout = this.timeouts.get(id);
    if (existingTimeout) {
      clearTimeout(existingTimeout);
      this.timeouts.delete(id);
    }

    // Create beacon state
    const state: BeaconState = {
      id,
      event,
      element,
      startTime: Date.now(),
      isActive: true,
    };

    this.activeBeacons.set(id, state);
    this.notifyListeners();

    // Schedule auto-deactivation
    const duration = event.duration ?? DEFAULT_BEACON_DURATION;
    const timeout = setTimeout(() => {
      this.deactivateBeacon(event.target, true);
    }, duration);
    this.timeouts.set(id, timeout);
  }

  /**
   * Deactivate a beacon by target selector
   * @param withFade If true, triggers fade animation before removal
   */
  deactivateBeacon(target: string, withFade: boolean = false): void {
    // Find beacon ID that contains this target
    const id = Array.from(this.activeBeacons.keys()).find((key) =>
      key.includes(target)
    );

    if (!id) return;

    // Clear any pending timeout
    const timeout = this.timeouts.get(id);
    if (timeout) {
      clearTimeout(timeout);
      this.timeouts.delete(id);
    }

    if (withFade) {
      // Trigger fade animation
      const state = this.activeBeacons.get(id);
      if (state) {
        state.isActive = false;
        this.notifyListeners();

        // Remove after fade animation completes
        setTimeout(() => {
          this.activeBeacons.delete(id);
          this.notifyListeners();
        }, BEACON_FADE_DURATION);
      }
    } else {
      // Immediate removal
      this.activeBeacons.delete(id);
      this.notifyListeners();
    }
  }

  /**
   * Deactivate all active beacons
   * Called when Judy is hidden to clean up all visual effects
   */
  deactivateAll(): void {
    // Clear all timeouts
    this.timeouts.forEach((timeout) => clearTimeout(timeout));
    this.timeouts.clear();

    // Clear all beacons
    this.activeBeacons.clear();
    this.notifyListeners();
  }

  /**
   * Get all currently active beacons
   */
  getActiveBeacons(): BeaconState[] {
    return Array.from(this.activeBeacons.values());
  }

  /**
   * Subscribe to beacon state changes
   * @returns Unsubscribe function
   */
  subscribe(listener: BeaconListener): () => void {
    this.listeners.add(listener);

    // Immediately notify with current state
    listener(this.getActiveBeacons());

    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Notify all listeners of state change
   */
  private notifyListeners(): void {
    const beacons = this.getActiveBeacons();
    this.listeners.forEach((listener) => {
      try {
        listener(beacons);
      } catch (error) {
        logger.error('Error in listener', { context: 'BeaconController', error: String(error) });
      }
    });
  }

  /**
   * Reset controller state (for testing)
   * Clears listeners FIRST to avoid notifying during cleanup
   */
  reset(): void {
    // Clear listeners first to avoid notifying during cleanup
    this.listeners.clear();

    // Then clear timeouts and beacons
    this.timeouts.forEach((timeout) => clearTimeout(timeout));
    this.timeouts.clear();
    this.activeBeacons.clear();
  }
}

// Singleton instance
export const beaconController = new BeaconController();
