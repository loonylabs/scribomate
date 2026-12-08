/**
 * Judy Assistant Type Definitions
 *
 * Judy is a non-AI, rule-based contextual assistant that provides
 * helpful tips based on user behavior and context.
 */

import type { BeaconEvent } from './beacon/beaconTypes';

// ============================================================================
// Trigger Types
// ============================================================================

/**
 * Events that can trigger a Judy rule
 */
export type JudyTrigger =
  | 'firstLogin' // User's first login after credit purchase
  | 'messageCount' // After N messages in a feature
  | 'error' // Error states (empty input, etc.)
  | 'manual' // User manually opened Judy
  | 'pageVisit' // User visits a page/feature
  | 'completion' // User completed a workflow/action
  | 'inactivity'; // User inactive for N seconds

/**
 * Frequency limit for rule triggers
 * - 'once': Only trigger once ever per user
 * - 'always': Can trigger every time condition is met
 * - number: Max N times total
 */
export type JudyFrequency = 'once' | 'always' | number;

// ============================================================================
// Feature Types
// ============================================================================

/**
 * Features where Judy can be active
 */
export type JudyFeature =
  | 'whiteboard'
  | 'book-creator'
  | 'section-creator'
  | 'mode-type-selection';

// ============================================================================
// Message Types
// ============================================================================

/**
 * CTA button configuration
 */
export interface JudyCTA {
  label: string;
  action: 'dismiss' | 'fillInput' | 'navigate' | 'startTour' | 'showBeacons' | 'openTab' | 'tour:continue' | 'tour:acknowledge';
  payload?: string; // e.g., navigation path, example input, or tab name
}

/**
 * Dismiss button configuration
 * Optionally can trigger an action before dismissing (e.g., open a tab)
 */
export interface JudyDismiss {
  label: string;
  /** Optional action to execute before dismissing */
  action?: 'dismiss' | 'fillInput' | 'navigate' | 'startTour' | 'showBeacons' | 'openTab' | 'tour:continue' | 'tour:acknowledge';
  /** Optional payload for the action */
  payload?: string;
}

/**
 * Message content displayed in Judy drawer
 */
export interface JudyMessage {
  title?: string;
  content: string;
  cta?: JudyCTA;
  dismiss?: JudyDismiss;
}

// ============================================================================
// Rule Definition
// ============================================================================

/**
 * State passed to rule condition functions
 */
export interface JudyUserState {
  userId: string;
  feature: JudyFeature;
  messageCount: number;
  isFirstLogin: boolean;
  isFirstVisit: boolean;
  currentInput: string;
  page?: string;
  /** Seconds of user inactivity (for inactivity trigger) */
  inactivitySeconds?: number;
  /** Last event that occurred (e.g., 'story:generated', 'entities:extracted') */
  lastEvent?: string;
  /** Current step in a multi-step workflow (e.g., 'draft' in Section Creator) */
  step?: string;
  /**
   * The trigger type for this check. Only rules matching this trigger will be evaluated.
   * If not specified, all rules are evaluated (legacy behavior).
   */
  trigger?: JudyTrigger;
}

/**
 * Complete rule definition
 */
export interface JudyRule {
  id: string;
  name: string;
  trigger: JudyTrigger;
  condition: (state: JudyUserState) => boolean;
  delay?: number; // ms to wait before showing (default: 0)
  messages: {
    default: JudyMessage;
  };
  frequency: JudyFrequency;
  /** If true, this rule triggers a multi-step tour instead of a single message */
  isTour?: boolean;
  /** Beacons to activate when this rule triggers */
  beacons?: BeaconEvent[];
}

// ============================================================================
// Database Types
// ============================================================================

/**
 * Interaction record stored in user_judy_interactions
 */
export interface JudyInteraction {
  id: string;
  user_id: string;
  rule_id: string;
  triggered_at: string;
  dismissed_at?: string;
  action_taken?: 'cta_clicked' | 'dismissed' | 'ignored' | 'manual_open';
  context?: Record<string, unknown>;
}

/**
 * Cache entry stored in user_judy_rules_cache
 */
export interface JudyRuleCache {
  user_id: string;
  rule_id: string;
  call_count: number;
  last_triggered_at?: string;
}

// ============================================================================
// Event Types
// ============================================================================

/**
 * Event emitted when Judy should show a tip
 */
export interface JudyShowEvent {
  rule: string;
  message: JudyMessage;
  context: Record<string, unknown>;
  /** If true, this is a tour step (not a regular tip) */
  isTour?: boolean;
  /** Tour progress for UI display (only when isTour is true) */
  tourProgress?: {
    current: number;
    total: number;
  };
  /**
   * If true, render the "Show me" pattern: drawer closes on confirmation,
   * beacon fires in the empty screen, drawer does NOT auto-reopen.
   * Set by emitters when the rule/step has an associated beacon target
   * that benefits from a free screen (mobile drawer fullscreen problem).
   */
  isShowMePattern?: boolean;
}

/**
 * Event emitted when user interacts with CTA
 */
export interface JudyCTAEvent {
  action: string;
  payload?: string;
}

/**
 * Event emitted when a tour is completed
 */
export interface JudyTourCompletedEvent {
  tourId: string;
}

/**
 * Event emitted when a tour requests sync with current UI state
 */
export interface JudyTourSyncRequestEvent {
  feature: string;
}

/**
 * All Judy event types
 */
export type JudyEventType =
  | 'judy:show'
  | 'judy:cta'
  | 'judy:dismiss'
  | 'judy:hide'
  | 'tour:completed'
  | 'tour:syncRequest';

export type JudyEventPayload = {
  'judy:show': JudyShowEvent;
  'judy:cta': JudyCTAEvent;
  'judy:dismiss': { ruleId: string };
  'judy:hide': Record<string, never>;
  'tour:completed': JudyTourCompletedEvent;
  'tour:syncRequest': JudyTourSyncRequestEvent;
};
