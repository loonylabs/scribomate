/**
 * UseCase Config Unit Tests
 *
 * Tests the tier-based use-case configuration (post 20260509 cfg_models
 * tier-and-display refactor). Concrete model names are no longer in the
 * config — they're resolved at runtime from `cfg_models.tier`. These
 * tests therefore assert against `SimpleTier` values, not model strings.
 */

import { describe, it, expect } from 'vitest';
import {
  USE_CASE_CONFIG,
  getDefaultTierForUseCase,
  getUseCaseConfig,
  isTierAvailableForUseCase,
  getAvailableTiersForUseCase,
  getMaxTokensForUseCase,
  DEFAULT_MAX_TOKENS,
} from '@/shared/config/usecase.config';
import { getDefaultReasoningEffortForUseCase } from '@/shared/config/model-availability.config';

describe('UseCase Config', () => {
  describe('Budget-Sensitive UseCase Defaults', () => {
    it('generate-title uses superBudget tier', () => {
      const config = getUseCaseConfig('generate-title');
      expect(config.default).toBe('superBudget');
      expect(getDefaultTierForUseCase('generate-title')).toBe('superBudget');
    });

    it('generate-compression uses superBudget tier', () => {
      const config = getUseCaseConfig('generate-compression');
      expect(config.default).toBe('superBudget');
      expect(getDefaultTierForUseCase('generate-compression')).toBe('superBudget');
    });

    it('whiteboard-chat (brainstorming) uses superBudget tier with no thinking', () => {
      const config = getUseCaseConfig('whiteboard-chat');
      expect(config.default).toBe('superBudget');
      expect(getDefaultTierForUseCase('whiteboard-chat')).toBe('superBudget');
      expect(getDefaultReasoningEffortForUseCase('whiteboard-chat')).toBe('none');
    });

    it('agent-conversation-reflection (brainstorming analysis) uses superBudget tier with no thinking', () => {
      const config = getUseCaseConfig('agent-conversation-reflection');
      expect(config.default).toBe('superBudget');
      expect(getDefaultTierForUseCase('agent-conversation-reflection')).toBe('superBudget');
      expect(getDefaultReasoningEffortForUseCase('agent-conversation-reflection')).toBe('none');
    });

    it('generate-whiteboard-story-section uses superBudget tier', () => {
      const config = getUseCaseConfig('generate-whiteboard-story-section');
      expect(config.default).toBe('superBudget');
      expect(getDefaultTierForUseCase('generate-whiteboard-story-section')).toBe('superBudget');
    });
  });

  describe('Premium UseCase Defaults', () => {
    it('generate-drafts uses premium tier', () => {
      const config = getUseCaseConfig('generate-drafts');
      expect(config.default).toBe('premium');
      expect(getDefaultTierForUseCase('generate-drafts')).toBe('premium');
    });

    it('generate-whiteboard-story-concept uses premium tier with no thinking', () => {
      const config = getUseCaseConfig('generate-whiteboard-story-concept');
      expect(config.default).toBe('premium');
      expect(getDefaultTierForUseCase('generate-whiteboard-story-concept')).toBe('premium');
      expect(getDefaultReasoningEffortForUseCase('generate-whiteboard-story-concept')).toBe('none');
    });
  });

  describe('No allround defaults (tier temporarily disabled)', () => {
    // The allround tier (Kimi) is intentionally not used as a default right
    // now — every use case falls back to superBudget / premium instead.
    // This invariant guards against re-introducing an allround default.
    it('no use case defaults to the allround tier', () => {
      for (const [useCase, config] of Object.entries(USE_CASE_CONFIG)) {
        expect(config.default, `${useCase} must not default to allround`).not.toBe('allround');
      }
    });
  });

  describe('USE_CASE_CONFIG completeness', () => {
    it('has configuration for all defined UseCases', () => {
      const expectedUseCases = [
        'generate-character',
        'generate-genre',
        'generate-setting',
        'generate-plot',
        'generate-narrative',
        'generate-audience',
        'generate-section',
        'generate-style',
        'generate-beats',
        'generate-drafts',
        'generate-critique',
        'generate-rewrite',
        'generate-summary',
        'generate-title',
        'generate-compression',
        'generate-synonyms',
        'whiteboard-chat',
        'whiteboard-decomposition',
        'whiteboard-wild-ideas',
        'whiteboard-extraction',
      ];

      expectedUseCases.forEach((useCase) => {
        expect(USE_CASE_CONFIG).toHaveProperty(useCase);
        expect(USE_CASE_CONFIG[useCase as keyof typeof USE_CASE_CONFIG].default).toBeDefined();
      });
    });
  });

  describe('isTierAvailableForUseCase', () => {
    it('returns true for whitelisted tiers (default = all three)', () => {
      // generate-title has no `available` field → all three tiers allowed
      expect(isTierAvailableForUseCase('superBudget', 'generate-title')).toBe(true);
      expect(isTierAvailableForUseCase('allround', 'generate-title')).toBe(true);
      expect(isTierAvailableForUseCase('premium', 'generate-title')).toBe(true);
    });

    it('respects per-use-case whitelists', () => {
      // generate-world-lore restricted to ['superBudget', 'premium']
      const tiers = getAvailableTiersForUseCase('generate-world-lore');
      expect(tiers).toContain('superBudget');
      expect(tiers).toContain('premium');
      expect(isTierAvailableForUseCase('superBudget', 'generate-world-lore')).toBe(true);
      expect(isTierAvailableForUseCase('allround', 'generate-world-lore')).toBe(false);
    });
  });

  describe('maxTokens Configuration', () => {
    it('DEFAULT_MAX_TOKENS is 16384', () => {
      expect(DEFAULT_MAX_TOKENS).toBe(16384);
    });

    it('getMaxTokensForUseCase returns default (16384) for standard entity creation', () => {
      expect(getMaxTokensForUseCase('generate-genre')).toBe(16384);
      expect(getMaxTokensForUseCase('generate-character')).toBe(16384);
      expect(getMaxTokensForUseCase('generate-beats')).toBe(16384);
    });

    it('getMaxTokensForUseCase returns custom values for illustration usecases', () => {
      expect(getMaxTokensForUseCase('illustration-extract-characters')).toBe(10240);
      expect(getMaxTokensForUseCase('illustration-translate-protagonist')).toBe(2048);
    });

    it('getMaxTokensForUseCase returns the small cap for weave-spark-pitch', () => {
      // Story Spark Reimagined: a 1-sentence pitch — sub-second on flash-lite.
      expect(getMaxTokensForUseCase('weave-spark-pitch')).toBe(512);
    });

    it('getMaxTokensForUseCase returns 2048 for generate-synonyms', () => {
      expect(getMaxTokensForUseCase('generate-synonyms')).toBe(2048);
    });

    it('USE_CASE_CONFIG entries have maxTokens property', () => {
      const config = getUseCaseConfig('generate-genre');
      expect(config).toHaveProperty('maxTokens');
      expect(typeof config.maxTokens).toBe('number');
    });
  });
});
