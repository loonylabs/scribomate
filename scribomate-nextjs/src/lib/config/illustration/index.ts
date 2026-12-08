/**
 * Illustration Configuration Exports
 *
 * Central export point for all illustration-related configurations.
 */

export {
  CHARACTER_COLORS,
  getCharacterColor,
  getCharacterColorById,
  type CharacterColorConfig,
} from './characterColors.config';

export {
  STYLE_REFERENCES,
  STYLE_REFERENCE_GROUPS,
  getStyleReferenceById,
  getStyleReferencePublicUrl,
  type StyleReference,
  type StyleReferenceGroup,
  type StyleReferenceGroupId,
} from './styleReferences.config';

export {
  LOCATION_COLORS,
  getLocationColor,
  getLocationColorById,
  type LocationColorConfig,
} from './locationColors.config';
