/**
 * Illustration Prompts Index
 *
 * Exports all prompt builders for illustration use cases.
 *
 * Note on localization patterns:
 * - Protagonist extraction uses bilingual prompts via the central PromptRegistry
 *   (see src/lib/ai/prompts/de/illustration/ and en/illustration/).
 *   This is because protagonist descriptions are free-text that needs LLM translation.
 *
 * - Section image prompts are TTI-only (always English) - no localization needed.
 */

export {
  getExtractSectionMomentsSystemMessage,
  buildExtractSectionMomentsUserMessage,
  MOMENT_DENSITY_RANGES,
} from './extract-section-moments.prompts';

export {
  getDiscoverSectionMomentSystemMessage,
  buildDiscoverSectionMomentUserMessage,
} from './discover-section-moment.prompts';

export {
  getGenerateMomentImagePromptSystemMessage,
  buildGenerateMomentImagePromptUserMessage,
} from './generate-moment-prompt.prompts';

export {
  getGenerateCharacterImagePromptSystemMessage,
  buildGenerateCharacterImagePromptUserMessage,
  type GenerateCharacterImagePromptInput,
} from './generate-character-image-prompt.prompts';

export {
  getInterpolatePromptsSystemMessage,
  buildInterpolatePromptsUserMessage,
  type InterpolatePromptsInput,
} from './interpolate-prompts.prompts';

export {
  getAnalyzeMomentRefSystemMessage,
  buildAnalyzeMomentRefTextInstruction,
} from './analyze-moment-ref.prompts';

export {
  getComposeMomentRefPromptSystemMessage,
  buildComposeMomentRefPromptUserMessage,
} from './compose-moment-ref-prompt.prompts';

export {
  getDiscoverMomentImageElementsSystemMessage,
  buildDiscoverMomentImageElementsTextInstruction,
  type DiscoverMomentImageElementsPromptInput,
} from './discover-image-elements.prompts';

export {
  getReassignMomentLocationSystemMessage,
  buildReassignMomentLocationUserMessage,
} from './reassign-moment-location.prompts';

export {
  buildPreviousSectionsBlock,
} from './shared/previousSectionsContext';
