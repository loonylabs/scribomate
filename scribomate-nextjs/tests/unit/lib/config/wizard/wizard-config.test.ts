/**
 * Tests for Wizard Configuration System
 *
 * Validates that the centralized wizard configuration
 * provides correct values for both Book Creator and Section Creator.
 */
import { describe, it, expect } from 'vitest';
import {
  BOOK_CREATOR_STEPS,
  BOOK_CREATOR_STEP_CONFIG,
  BOOK_CREATOR_WIZARD,
  bookCreatorStepToUseCase,
  SECTION_CREATOR_STEPS,
  SECTION_CREATOR_STEP_CONFIG,
  SECTION_CREATOR_WIZARD,
  sectionCreatorStepToUseCase,
  getStepIndex,
  getStepConfig,
  WIZARD_REGISTRY,
  getWizardDefinition,
  isValidStep,
  getNextStep,
  getPreviousStep,
  isFirstStep,
  isLastStep,
} from '@/lib/config/wizard';

describe('Book Creator Wizard Config', () => {
  describe('BOOK_CREATOR_STEPS', () => {
    it('should have 11 steps in correct order', () => {
      expect(BOOK_CREATOR_STEPS).toHaveLength(11);
      expect(BOOK_CREATOR_STEPS[0]).toBe('bookType');
      expect(BOOK_CREATOR_STEPS[10]).toBe('review');
    });

    it('should include all required steps', () => {
      const expectedSteps = [
        'bookType', 'genre', 'worldLore', 'setting', 'audience',
        'plot', 'narrative', 'style', 'character', 'section', 'review'
      ];
      expect([...BOOK_CREATOR_STEPS]).toEqual(expectedSteps);
    });
  });

  describe('BOOK_CREATOR_STEP_CONFIG', () => {
    it('should have config for each step', () => {
      for (const step of BOOK_CREATOR_STEPS) {
        const config = BOOK_CREATOR_STEP_CONFIG[step];
        expect(config).toBeDefined();
        expect(config.icon).toBeDefined();
        expect(config.labelKey).toBeDefined();
        expect(config.descriptionKey).toBeDefined();
      }
    });

    it('should have correct i18n keys format', () => {
      const genreConfig = BOOK_CREATOR_STEP_CONFIG.genre;
      expect(genreConfig.labelKey).toBe('genre.panel.title');
      expect(genreConfig.descriptionKey).toBe('genre.step.description');
    });
  });

  describe('bookCreatorStepToUseCase', () => {
    it('should map genre to generate-genre', () => {
      expect(bookCreatorStepToUseCase('genre')).toBe('generate-genre');
    });

    it('should map character to generate-character', () => {
      expect(bookCreatorStepToUseCase('character')).toBe('generate-character');
    });

    it('should map AI steps to valid use cases and return null for non-AI steps', () => {
      const nonAISteps = ['bookType', 'review'];
      for (const step of BOOK_CREATOR_STEPS) {
        const useCase = bookCreatorStepToUseCase(step);
        if (nonAISteps.includes(step)) {
          expect(useCase).toBeNull();
        } else {
          expect(useCase).toBeDefined();
          expect(typeof useCase).toBe('string');
        }
      }
    });
  });

  describe('BOOK_CREATOR_WIZARD', () => {
    it('should have correct structure', () => {
      expect(BOOK_CREATOR_WIZARD.steps).toBe(BOOK_CREATOR_STEPS);
      expect(BOOK_CREATOR_WIZARD.config).toBe(BOOK_CREATOR_STEP_CONFIG);
      expect(BOOK_CREATOR_WIZARD.initialStep).toBe('bookType');
      expect(BOOK_CREATOR_WIZARD.storageKey).toBe('bookCreator');
    });
  });
});

describe('Section Creator Wizard Config', () => {
  describe('SECTION_CREATOR_STEPS', () => {
    it('should have 3 steps in correct order (beats, drafts, summary)', () => {
      expect(SECTION_CREATOR_STEPS).toHaveLength(3);
      expect(SECTION_CREATOR_STEPS[0]).toBe('beats');
      expect(SECTION_CREATOR_STEPS[1]).toBe('drafts');
      expect(SECTION_CREATOR_STEPS[2]).toBe('summary');
    });

    it('should not include rewrite or critique (both handled via ContentDialog)', () => {
      expect(SECTION_CREATOR_STEPS).not.toContain('rewrite');
      expect(SECTION_CREATOR_STEPS).not.toContain('critique');
    });
  });

  describe('sectionCreatorStepToUseCase', () => {
    it('should map beats to generate-beats', () => {
      expect(sectionCreatorStepToUseCase('beats')).toBe('generate-beats');
    });

    it('should map drafts to generate-drafts', () => {
      expect(sectionCreatorStepToUseCase('drafts')).toBe('generate-drafts');
    });

    it('should map summary to generate-summary', () => {
      expect(sectionCreatorStepToUseCase('summary')).toBe('generate-summary');
    });
  });

  describe('SECTION_CREATOR_WIZARD', () => {
    it('should have correct structure', () => {
      expect(SECTION_CREATOR_WIZARD.steps).toBe(SECTION_CREATOR_STEPS);
      expect(SECTION_CREATOR_WIZARD.config).toBe(SECTION_CREATOR_STEP_CONFIG);
      expect(SECTION_CREATOR_WIZARD.initialStep).toBe('beats');
      expect(SECTION_CREATOR_WIZARD.storageKey).toBe('sectionCreator');
    });
  });
});

describe('Wizard Helper Functions', () => {
  describe('getStepIndex', () => {
    it('should return 1-based index', () => {
      expect(getStepIndex(BOOK_CREATOR_STEPS, 'bookType')).toBe(1);
      expect(getStepIndex(BOOK_CREATOR_STEPS, 'genre')).toBe(2);
      expect(getStepIndex(BOOK_CREATOR_STEPS, 'worldLore')).toBe(3);
      expect(getStepIndex(BOOK_CREATOR_STEPS, 'review')).toBe(11);
    });

    it('should return 0 for invalid step', () => {
      expect(getStepIndex(BOOK_CREATOR_STEPS, 'invalid' as any)).toBe(0);
    });
  });

  describe('getStepConfig', () => {
    it('should return correct config', () => {
      const config = getStepConfig(BOOK_CREATOR_STEP_CONFIG, 'genre');
      expect(config.labelKey).toBe('genre.panel.title');
    });
  });
});

describe('Wizard Registry', () => {
  describe('WIZARD_REGISTRY', () => {
    it('should contain both wizards', () => {
      expect(WIZARD_REGISTRY.bookCreator).toBeDefined();
      expect(WIZARD_REGISTRY.sectionCreator).toBeDefined();
    });
  });

  describe('getWizardDefinition', () => {
    it('should return correct wizard', () => {
      const bookWizard = getWizardDefinition('bookCreator');
      expect(bookWizard.initialStep).toBe('bookType');

      const sectionWizard = getWizardDefinition('sectionCreator');
      expect(sectionWizard.initialStep).toBe('beats');
    });
  });

  describe('isValidStep', () => {
    it('should validate steps correctly', () => {
      expect(isValidStep('bookCreator', 'genre')).toBe(true);
      expect(isValidStep('bookCreator', 'beats')).toBe(false);
      expect(isValidStep('sectionCreator', 'beats')).toBe(true);
      expect(isValidStep('sectionCreator', 'genre')).toBe(false);
    });
  });

  describe('getNextStep', () => {
    it('should return next step', () => {
      expect(getNextStep(BOOK_CREATOR_WIZARD, 'bookType')).toBe('genre');
      expect(getNextStep(BOOK_CREATOR_WIZARD, 'genre')).toBe('worldLore');
      expect(getNextStep(BOOK_CREATOR_WIZARD, 'worldLore')).toBe('setting');
    });

    it('should return undefined for last step', () => {
      expect(getNextStep(BOOK_CREATOR_WIZARD, 'review')).toBeUndefined();
    });
  });

  describe('getPreviousStep', () => {
    it('should return previous step', () => {
      expect(getPreviousStep(BOOK_CREATOR_WIZARD, 'genre')).toBe('bookType');
      expect(getPreviousStep(BOOK_CREATOR_WIZARD, 'worldLore')).toBe('genre');
      expect(getPreviousStep(BOOK_CREATOR_WIZARD, 'setting')).toBe('worldLore');
    });

    it('should return undefined for first step', () => {
      expect(getPreviousStep(BOOK_CREATOR_WIZARD, 'bookType')).toBeUndefined();
    });
  });

  describe('isFirstStep / isLastStep', () => {
    it('should identify first and last steps', () => {
      expect(isFirstStep(BOOK_CREATOR_WIZARD, 'bookType')).toBe(true);
      expect(isFirstStep(BOOK_CREATOR_WIZARD, 'genre')).toBe(false);
      expect(isLastStep(BOOK_CREATOR_WIZARD, 'review')).toBe(true);
      expect(isLastStep(BOOK_CREATOR_WIZARD, 'genre')).toBe(false);
    });
  });
});
