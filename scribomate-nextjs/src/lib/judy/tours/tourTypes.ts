/**
 * Tour Types - TypeScript interfaces for First Visit Tours
 *
 * Tours are sequential, multi-step guidance flows that trigger
 * when a user visits a feature for the first time.
 */

import type { JudyFeature } from '../judyTypes';

// ============================================================================
// Tour Step
// ============================================================================

/**
 * A single step in a tour
 */
/** Default beacon duration in milliseconds */
export const DEFAULT_TOUR_BEACON_DURATION = 3000;

export interface TourStep {
  /** Unique identifier for this step */
  id: string;
  /** Message content for this step */
  message: {
    title?: string;
    content: string;
  };
  /** CSS selector for beacon integration */
  target?: string;
  /** Event name to wait for (e.g., 'input:change') - advances tour on event */
  waitForAction?: string;
  /** Auto-advance after N ms (default: 5000) - DEPRECATED, prefer step-synchronized tours */
  autoAdvanceDelay?: number;
  /**
   * For step-synchronized tours: The UI step name that triggers this tour step.
   * E.g., 'hero' for Story Spark hero step.
   * When set, this tour step is shown when the user navigates to this UI step.
   */
  triggerOnStep?: string;
  /**
   * Duration in ms for the beacon highlight on this step.
   * Default: 5000ms (5 seconds)
   */
  beaconDuration?: number;
}

// ============================================================================
// Tour Definition
// ============================================================================

/**
 * Complete tour definition with all steps
 */
export interface TourDefinition {
  /** Unique identifier (matches rule ID) */
  id: string;
  /** Human-readable name */
  name: string;
  /** Feature this tour is for */
  feature: JudyFeature;
  /** Sequential steps */
  steps: TourStep[];
  /** Message shown on tour completion */
  completionMessage: {
    title: string;
    content: string;
  };
  /**
   * Step-synchronized mode: Tour steps are triggered by UI step changes.
   * "Verstanden" button only closes Judy, doesn't advance the tour.
   * Tour advances when user navigates to a new UI step.
   * Set to the event prefix (e.g., 'tour:storyspark:step:') to enable.
   */
  stepSyncEventPrefix?: string;
}

// ============================================================================
// Tour State (Runtime)
// ============================================================================

/**
 * Current state of an active tour
 */
export interface TourState {
  /** ID of the active tour */
  tourId: string;
  /** Current step index (0-based) */
  currentStepIndex: number;
  /** Whether tour is currently running */
  isActive: boolean;
  /** Timestamp when tour started */
  startedAt: number;
}

// ============================================================================
// Tour Progress (for UI)
// ============================================================================

/**
 * Progress information for UI display
 */
export interface TourProgress {
  /** Current step number (1-based) */
  current: number;
  /** Total number of steps */
  total: number;
}
