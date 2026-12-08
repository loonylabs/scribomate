/**
 * Tours Module - First Visit Tour System
 *
 * Exports:
 * - tourController: Singleton for managing tour lifecycle
 * - TOUR_DEFINITIONS: Array of all tour definitions
 * - Type exports for TypeScript
 */

export { tourController } from './tourController';
export { TOUR_DEFINITIONS, getTourDefinition, getTourByFeature } from './tourDefinitions';
export type { TourStep, TourDefinition, TourState, TourProgress } from './tourTypes';
