/**
 * Book Creator AI UseCase exports
 */

export {
  CreateGenreUseCase,
  createGenreUseCase,
  type CreateGenreRequest,
  type CreateGenreResult,
  // Note: GenreDetails removed - use Genre from @/types/ScribomateBookData
} from './create-genre.usecase';

export {
  CreateSettingUseCase,
  createSettingUseCase,
  type CreateSettingRequest,
  type CreateSettingResult,
  type SettingDetails,
  type AtmosphereDetails
} from './create-setting.usecase';

export {
  CreateAudienceUseCase,
  createAudienceUseCase,
  type CreateAudienceRequest,
  type CreateAudienceResult,
  type AudienceDetails
} from './create-audience.usecase';

export {
  CreatePlotUseCase,
  createPlotUseCase,
  type CreatePlotRequest,
  type CreatePlotResult,
  type PlotDetails
} from './create-plot.usecase';

export {
  CreateNarrativeUseCase,
  createNarrativeUseCase,
  type CreateNarrativeRequest,
  type CreateNarrativeResult,
  type NarrativeDetails,
  type NarrativeImpact,
  type NarrativeStyleElements
} from './create-narrative.usecase';

export {
  CreateStyleUseCase,
  createStyleUseCase,
  type CreateStyleRequest,
  type CreateStyleResult,
  type StyleDetails
} from './create-style.usecase';

export {
  CreateCharacterUseCase,
  createCharacterUseCase,
  type CreateCharacterRequest,
  type CreateCharacterResult,
  type CharacterDetails,
  type CharacterRelationships
} from './create-character.usecase';

export {
  CreateBookTitleUseCase,
  createBookTitleUseCase,
  type CreateBookTitleRequest,
  type CreateBookTitleResult,
  type BookTitleDetails
} from './create-book-title.usecase';

export {
  CreateSectionUseCase,
  createSectionUseCase,
  type CreateSectionRequest,
  type CreateSectionResult,
  type SectionDetails
} from './create-section.usecase';
