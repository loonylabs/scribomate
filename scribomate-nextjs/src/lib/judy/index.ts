/**
 * Judy Assistant - Public API
 *
 * Re-exports all public types and utilities for the Judy system.
 */

// Types
export type {
  JudyTrigger,
  JudyFrequency,
  JudyFeature,
  JudyCTA,
  JudyDismiss,
  JudyMessage,
  JudyUserState,
  JudyRule,
  JudyInteraction,
  JudyRuleCache,
  JudyShowEvent,
  JudyCTAEvent,
  JudyEventType,
  JudyEventPayload,
  JudyTourCompletedEvent,
} from './judyTypes';

// Rules
export { JUDY_RULES, getJudyRule, getRulesByTrigger } from './judyRules';

// Engine
export { JudyEngine, judyEngine } from './judyEngine';

// Event Bus
export { judyEventBus } from './judyEventBus';
export type { TourActionEvent } from './judyEventBus';

// Service
export {
  getCacheEntry,
  incrementCacheEntry,
  createInteraction,
  updateInteraction,
  getAllCacheEntries,
  isFirstTimeUser,
  getJudyPreferences,
  updateJudyPreference,
} from './judyService';
export type { JudyPreferences } from './judyService';

// Tours
export {
  tourController,
  TOUR_DEFINITIONS,
  getTourDefinition,
  getTourByFeature,
} from './tours';
export type { TourStep, TourDefinition, TourState, TourProgress } from './tours';

// Beacon System (Story 3)
export {
  beaconController,
  getBeaconsForRule,
  activateBeaconEvent,
  activateBeaconsForRule,
  deactivateBeaconsForRule,
  initializeBeaconBridge,
  DEFAULT_BEACON_DURATION,
  BEACON_FADE_DURATION,
} from './beacon';
export type {
  BeaconType,
  BeaconIntensity,
  BeaconEvent,
  BeaconState,
  BeaconActivatePayload,
  BeaconDeactivatePayload,
} from './beacon';

// Mira Cards reactive FAQ (data model + pure helpers)
export {
  MIRA_FAQ,
  MIRA_DATA_TOUR_TARGETS,
  MIRA_DATA_TOUR_TARGET_VALUES,
  MIRA_FAQ_SEEN_KEY_PREFIX,
  getMiraFaq,
  getMiraFaqScope,
  miraFaqSeenKey,
  miraBeaconSelector,
  deriveShowHelpDot,
} from './faq/miraFaq';
export type { MiraFaqScope, MiraFaqItem, MiraDataTourTarget } from './faq/miraFaq';
