/**
 * Beacon System Type Definitions
 *
 * Beacons are visual highlighting effects that synchronize with Judy messages
 * to draw attention to specific UI elements.
 */

// ============================================================================
// Beacon Types
// ============================================================================

/**
 * Types of beacons that can be activated
 */
export type BeaconType =
  | 'beacon:highlight' // General highlighting (navigation, features)
  | 'beacon:help' // Help/assistance indicator (input fields, actions)
  | 'beacon:celebrate' // Celebration effect (completion, success)
  | 'beacon:dim'; // Dim/disable effect (unavailable items)

/**
 * Intensity levels for beacon animations
 */
export type BeaconIntensity = 'soft' | 'strong' | 'spotlight';

// ============================================================================
// Beacon Event
// ============================================================================

/**
 * Event definition for activating a beacon
 */
export interface BeaconEvent {
  /** Type of beacon to display */
  type: BeaconType;
  /** CSS selector for target element(s) */
  target: string;
  /** Animation intensity (default: 'soft') */
  intensity?: BeaconIntensity;
  /** Duration in milliseconds (default: 8000) */
  duration?: number;
  /** Override default color (CSS variable name without var()) */
  color?: string;
}

// ============================================================================
// Beacon State
// ============================================================================

/**
 * Runtime state of an active beacon
 */
export interface BeaconState {
  /** Unique identifier for this beacon instance */
  id: string;
  /** Original event that created this beacon */
  event: BeaconEvent;
  /** Reference to the target DOM element */
  element: Element | null;
  /** Timestamp when beacon was activated */
  startTime: number;
  /** Whether beacon is currently visible (false during fade-out) */
  isActive: boolean;
}

// ============================================================================
// Beacon Controller Events
// ============================================================================

/**
 * Event payload for beacon:activate
 */
export type BeaconActivatePayload = BeaconEvent;

/**
 * Event payload for beacon:deactivate
 */
export interface BeaconDeactivatePayload {
  target: string;
}

// ============================================================================
// Constants
// ============================================================================

/** Default beacon duration in milliseconds */
export const DEFAULT_BEACON_DURATION = 3000;

/** Fade out animation duration in milliseconds */
export const BEACON_FADE_DURATION = 500;
