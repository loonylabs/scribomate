// src/shared/utils/FlatFormatter/presets/index.ts

// Base class export
export { BasePreset } from './BasePreset';
export type { BaseEntity, ProcessedEntity } from './BasePreset';

// Preset class exports & Singleton Instances
export { CharacterPreset, characterPreset } from './CharacterPresets';
export { GenrePreset, genrePreset } from './GenrePresets';
export { SettingPreset, settingPreset } from './SettingPresets';
export { PlotPreset, plotPreset } from './PlotPresets';
export { AudiencePreset, audiencePreset } from './AudiencePresets';
export { NarrativPreset, narrativPreset } from './NarrativPresets';
export { StylePreset, stylePreset } from './StylePresets';
export { WorldLorePreset, worldLorePreset } from './WorldLorePresets';
export { OtherEpisodesPreset, otherEpisodesPreset } from './OtherEpisodesPreset';
export type { BookCreatorSeriesContext, OtherEpisodeContext } from './OtherEpisodesPreset';
export { SectionSummaryPreset, sectionSummaryPreset } from './SectionSummaryPresets';
export { SectionPreset, sectionPreset } from './SectionPresets';
export { BeatPreset, beatPreset } from './BeatPresets';
export { DraftPreset, draftPreset } from './DraftPresets';
export { PolishPreset, polishPreset } from './PolishPresets';

// Compression Presets
export {
  CompressionPresetBase,
  CharacterCompressionPreset,
  GenreCompressionPreset,
  PlotCompressionPreset,
  SettingCompressionPreset,
  NarrativeCompressionPreset,
  AudienceCompressionPreset,
  getCompressionPreset
} from './CompressionPresets';

export type { CompressionLevel } from './CompressionPresets';

// FlatFormatter exports (from library)
export {
  FlatFormatter,
  FormatConfigurator
} from '@loonylabs/llm-middleware';