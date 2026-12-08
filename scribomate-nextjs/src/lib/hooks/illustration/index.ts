/**
 * Illustration Hooks Index
 *
 * Exports all hooks for illustration management.
 */

export { useIllustrationExport } from './useIllustrationExport';
export { useSectionImages } from './useSectionImages';
export type {
  SectionImageStatus,
  ImageExportJob,
  UseSectionImagesReturn,
} from './useSectionImages';

export { useCharacterIllustrations } from './useCharacterIllustrations';
export type {
  CharacterWithStatus,
  CharacterImageJob,
  UseCharacterIllustrationsReturn,
} from './useCharacterIllustrations';

export { useMomentLayout } from './useMomentLayout';
export type { UseMomentLayoutReturn } from './useMomentLayout';

/** @deprecated Use useMomentLayout instead */
export { useMomentLayout as usePdfMomentSettings } from './useMomentLayout';
/** @deprecated Use UseMomentLayoutReturn instead */
export type { UseMomentLayoutReturn as UsePdfMomentSettingsReturn } from './useMomentLayout';

export { useAiSuggestedPositions } from './useAiSuggestedPositions';
export type {
  UseAiSuggestedPositionsProps,
  UseAiSuggestedPositionsReturn,
  ParagraphBoundary,
} from './useAiSuggestedPositions';
