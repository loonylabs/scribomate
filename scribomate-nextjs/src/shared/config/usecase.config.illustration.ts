/**
 * Illustration Domain — Execution Configuration
 *
 * maxTokens, retries, retryTier for illustration use cases.
 * Frontend model availability lives in model-availability.config.ts.
 */
import type { UseCaseExecConfig } from './model-availability.config';

export type IllustrationUseCase =
  | 'illustration-extract-characters'
  | 'illustration-translate-protagonist'
  | 'illustration-extract-section-moments'
  | 'illustration-discover-section-moment'
  | 'illustration-reassign-moment-location'
  | 'illustration-generate-moment-prompt'
  | 'illustration-generate-character-prompt'
  | 'illustration-interpolate-prompts'
  | 'illustration-describe-image'
  | 'illustration-analyze-moment-ref'
  | 'illustration-compose-moment-ref-prompt';

export const ILLUSTRATION_EXEC_CONFIG: Record<IllustrationUseCase, UseCaseExecConfig> = {
  'illustration-extract-characters': {
    maxTokens: 10240, // Multiple characters with visual details (mode-based: 1-2 or up to 5)
    retries: 2, // Retry on parse failure instead of using fallback character
    retryTier: 'premium',
  },
  'illustration-translate-protagonist': {
    maxTokens: 2048, // Translation is shorter than extraction
  },
  'illustration-extract-section-moments': {
    maxTokens: 10240, // Structured output for 2-4 moments
    retries: 2,
    retryTier: 'premium',
  },
  'illustration-discover-section-moment': {
    maxTokens: 4096, // Single moment with anchorContext
    retries: 2,
    retryTier: 'premium',
  },
  'illustration-reassign-moment-location': {
    maxTokens: 4096, // Reasoning + location recommendation
    retries: 1,
    retryTier: 'premium',
  },
  'illustration-generate-moment-prompt': {
    maxTokens: 2048, // Single optimized prompt output
    retries: 2,
    retryTier: 'allround',
  },
  'illustration-generate-character-prompt': {
    maxTokens: 2048, // Single optimized character prompt output
  },
  'illustration-interpolate-prompts': {
    maxTokens: 2048, // Short prompts x max 3
  },
  'illustration-describe-image': {
    maxTokens: 1024, // Image description is short
  },
  'illustration-analyze-moment-ref': {
    maxTokens: 2048, // Structured JSON with shared elements + consistency instructions
  },
  'illustration-compose-moment-ref-prompt': {
    maxTokens: 2048, // Single composed TTI prompt output
    retries: 2,
    retryTier: 'allround',
  },
};
