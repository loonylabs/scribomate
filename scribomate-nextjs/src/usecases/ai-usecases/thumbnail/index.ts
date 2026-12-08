/**
 * Thumbnail UseCases
 *
 * Generate optimized TTI prompts for YouTube thumbnail images.
 * Suggest catchy title/subtitle text for thumbnail overlays.
 */

export {
  generateThumbnailPromptUseCase,
  GenerateThumbnailPromptUseCase,
  type ThumbnailPromptInput,
  type GenerateThumbnailPromptRequest,
  type GenerateThumbnailPromptResult,
} from './generate-thumbnail-prompt.usecase';

export {
  suggestThumbnailTitleUseCase,
  SuggestThumbnailTitleUseCase,
  type SuggestThumbnailTitleInput,
  type SuggestThumbnailTitleRequest,
  type SuggestThumbnailTitleResult,
} from './suggest-thumbnail-title.usecase';

export {
  suggestThumbnailSubtitleUseCase,
  SuggestThumbnailSubtitleUseCase,
  type SuggestThumbnailSubtitleInput,
  type SuggestThumbnailSubtitleRequest,
  type SuggestThumbnailSubtitleResult,
} from './suggest-thumbnail-subtitle.usecase';

export {
  extractThumbnailContextUseCase,
  ExtractThumbnailContextUseCase,
  type ExtractThumbnailContextInput,
  type ExtractThumbnailContextRequest,
  type ExtractThumbnailContextResult,
} from './extract-thumbnail-context.usecase';
