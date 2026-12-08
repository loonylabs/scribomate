/**
 * Beacon System - Public API
 *
 * Re-exports all beacon-related types and utilities.
 */

// Types
export type {
  BeaconType,
  BeaconIntensity,
  BeaconEvent,
  BeaconState,
  BeaconActivatePayload,
  BeaconDeactivatePayload,
} from './beaconTypes';

// Constants
export { DEFAULT_BEACON_DURATION, BEACON_FADE_DURATION } from './beaconTypes';

// Controller
export { beaconController } from './beaconController';

// Bridge
export {
  getBeaconsForRule,
  activateBeaconEvent,
  activateBeaconsForRule,
  deactivateBeaconsForRule,
  initializeBeaconBridge,
} from './judyBeaconBridge';
