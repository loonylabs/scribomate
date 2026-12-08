/**
 * TTV (Text-to-Video) Module
 *
 * Exports all TTV-related functionality for video generation.
 *
 * @see TTV Integration Plan
 */

// Service
export {
  getTTVService,
  generateVideo,
  refreshVideoUrl,
  deleteVideo,
  deleteAllVideosForBook,
  deleteAllVideosForUser,
  loadMomentImage,
} from './ttvService';

// Quota
export {
  calculateTTVCredits,
  calculateTTVCreditsForDuration,
  getEstimatedTTVCredits,
  getTTVCreditsPerSecond,
  getTTVCostDollars,
  formatTTVCredits,
  formatTTVCostEstimate,
  hasEnoughCreditsForVideo,
} from './ttvQuota';

// Types
export * from './types';
