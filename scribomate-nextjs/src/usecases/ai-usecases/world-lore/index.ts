/**
 * WorldLore UseCases Index
 *
 * Exports all WorldLore-related use cases:
 * - GenerateWorldLoreUseCase: Creates WorldLore for Book Creator
 * - ValidateLoreConsistencyUseCase: Validates content against WorldLore
 * - ExtractLoreFactsUseCase: Extracts facts from written content
 *
 * @since WorldLore Feature - Enhanced World Building
 */

// Generation
export {
  GenerateWorldLoreUseCase,
  generateWorldLoreUseCase,
  type GenerateWorldLoreRequest,
  type GenerateWorldLoreResult,
} from './generate-world-lore.usecase';

// Validation
export {
  ValidateLoreConsistencyUseCase,
  validateLoreConsistencyUseCase,
  type ValidateLoreConsistencyRequest,
  type ValidateLoreConsistencyResult,
  type ValidateLoreInput,
  type SectionContext,
} from './validate-lore-consistency.usecase';

// Extraction
export {
  ExtractLoreFactsUseCase,
  extractLoreFactsUseCase,
  type ExtractLoreFactsRequest,
  type ExtractLoreFactsResult,
  type ExtractLoreInput,
} from './extract-lore-facts.usecase';
