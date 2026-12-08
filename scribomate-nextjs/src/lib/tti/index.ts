/**
 * TTI Module Exports
 *
 * Central export point for all TTI-related functionality.
 */

// Types
export type {
  IllustrationData,
  TTIGenerationRequest,
  TTIGenerationResult,
  TTIErrorCode,
} from '@/shared/types/tti.types';

export { TTIOperationError } from '@/shared/types/tti.helpers';

export type { IllustrationCharacter, CharacterImage } from '@/shared/types/tti.character.types';
export type { SectionImage } from '@/shared/types/tti.moment.types';

// Service
export {
  getTTIService,
  generateImage,
  refreshImageUrl,
  deleteImage,
  deleteAllImagesForBook,
  deleteAllImagesForUser,
} from './ttiService';

// Quota
export {
  calculateTTICredits,
  getEstimatedTTICredits,
  getTTICreditsPerImage,
  formatTTICredits,
} from './ttiQuota';
