/**
 * IllustrationDataProvider Module
 *
 * Exports for the mode-specific data abstraction layer.
 *
 * @see Architecture Plan: IllustrationDataProvider Abstraction Layer
 */

// Types
export type {
  IllustrationDataProvider,
  StoryContext,
  SectionContent,
  RawSectionData,
  ExistingCharacterEntity,
  ProviderBookData,
  ProviderConstructorParams,
} from './types';

// Base class (for extension if needed)
export { BaseIllustrationDataProvider } from './IllustrationDataProvider';

// Concrete providers
export { WhiteboardDataProvider } from './WhiteboardDataProvider';
export { BookCreatorDataProvider } from './BookCreatorDataProvider';

// Factory
export {
  createIllustrationDataProvider,
  detectBookCreationMode,
  canCreateProvider,
} from './IllustrationDataProviderFactory';
