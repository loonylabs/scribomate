/**
 * Thumbnail Configuration Exports
 *
 * Central export point for all thumbnail-related configurations.
 */

export {
  THUMBNAIL_REFERENCES,
  getThumbnailReferenceById,
  type ThumbnailReference,
  type ThumbnailStyleTag,
} from './thumbnailReferences.config';

export {
  THUMBNAIL_PRESETS,
  getThumbnailPreset,
  getDefaultThumbnailPreset,
  type ThumbnailPresetId,
  type ThumbnailPreset,
} from './thumbnailPresets.config';

export {
  THUMBNAIL_MOODS,
  getThumbnailMood,
  getDefaultMoodForAgeGroup,
  VALID_THUMBNAIL_MOOD_IDS,
  type ThumbnailMoodId,
  type ThumbnailMood,
} from './thumbnailMoods.config';

export {
  OVERLAY_PRESETS,
  drawOverlayPreset,
  getOverlayPreset,
  type OverlayPresetId,
  type OverlayPreset,
  type OverlayPresetDefaults,
} from './overlayPresets.config';

export {
  TEXT_EFFECT_PRESETS,
  getTextEffectPreset,
  type TextEffectPresetId,
  type TextEffectPreset,
} from './textEffectPresets.config';
