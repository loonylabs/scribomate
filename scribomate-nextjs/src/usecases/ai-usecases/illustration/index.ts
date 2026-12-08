/**
 * Illustration UseCases Index
 *
 * Exports all illustration-related use cases and types.
 * All UseCases extend IllustrationBaseUseCase (-> EntityCreatorBaseUseCase).
 */

// Base class for illustration UseCases
export {
  IllustrationBaseUseCase,
  type IllustrationBaseRequest,
} from './illustration-base.usecase';

// Use Cases
export {
  ExtractCharactersUnifiedUseCase,
  extractCharactersUnifiedUseCase,
  type ExtractCharactersUnifiedRequest,
  type ExtractCharactersUnifiedResult,
} from './ExtractCharactersUnifiedUseCase';

export {
  TranslateProtagonistToEnglishUseCase,
  translateProtagonistToEnglishUseCase,
  type TranslateProtagonistToEnglishRequest,
  type TranslateProtagonistToEnglishResult,
  type TranslateCharacterInput,
} from './TranslateProtagonistToEnglishUseCase';

export {
  ExtractSectionMomentsUseCase,
  extractSectionMomentsUseCase,
  type ExtractSectionMomentsRequest,
  type ExtractSectionMomentsUseCaseResult,
} from './ExtractSectionMomentsUseCase';

export {
  GenerateMomentImagePromptUseCase,
  generateMomentImagePromptUseCase,
  type GenerateMomentImagePromptRequest,
  type GenerateMomentImagePromptUseCaseResult,
} from './GenerateMomentImagePromptUseCase';

export {
  GenerateCharacterImagePromptUseCase,
  generateCharacterImagePromptUseCase,
  type GenerateCharacterImagePromptRequest,
  type GenerateCharacterImagePromptResult,
} from './GenerateCharacterImagePromptUseCase';

export {
  InterpolatePromptsUseCase,
  interpolatePromptsUseCase,
  type InterpolatePromptsRequest,
  type InterpolatePromptsResult,
} from './InterpolatePromptsUseCase';

export {
  DescribeImageUseCase,
  describeImageUseCase,
  type DescribeImageRequest,
  type DescribeImageResult,
} from './DescribeImageUseCase';

export {
  AnalyzeMomentRefUseCase,
  analyzeMomentRefUseCase,
  type AnalyzeMomentRefRequest,
  type AnalyzeMomentRefUseCaseResult,
} from './AnalyzeMomentRefUseCase';

export {
  ComposeMomentRefPromptUseCase,
  composeMomentRefPromptUseCase,
  type ComposeMomentRefPromptRequest,
  type ComposeMomentRefPromptUseCaseResult,
} from './ComposeMomentRefPromptUseCase';

export {
  DiscoverMomentImageElementsUseCase,
  discoverMomentImageElementsUseCase,
  type DiscoverMomentImageElementsRequest,
  type DiscoverMomentImageElementsUseCaseResult,
} from './DiscoverMomentImageElementsUseCase';

export {
  ReassignMomentLocationUseCase,
  reassignMomentLocationUseCase,
  type ReassignMomentLocationRequest,
  type ReassignMomentLocationUseCaseResult,
} from './ReassignMomentLocationUseCase';

