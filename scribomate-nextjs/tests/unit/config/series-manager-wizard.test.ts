/**
 * Series Manager Wizard Configuration Tests
 *
 * @since BS04 - Series Manager
 */

import { describe, it, expect } from 'vitest';
import {
  SERIES_MANAGER_STEPS,
  SERIES_MANAGER_STEP_CONFIG,
  SERIES_MANAGER_WIZARD,
  seriesManagerStepToUseCase,
} from '@/lib/config/wizard/seriesManager.config';
import { WIZARD_REGISTRY, isValidStep, getNextStep, getPreviousStep } from '@/lib/config/wizard/registry';

describe('Series Manager Wizard Config', () => {
  it('has all steps defined in config', () => {
    for (const step of SERIES_MANAGER_STEPS) {
      expect(SERIES_MANAGER_STEP_CONFIG[step]).toBeDefined();
      expect(SERIES_MANAGER_STEP_CONFIG[step].icon).toBeDefined();
      expect(SERIES_MANAGER_STEP_CONFIG[step].labelKey).toBeTruthy();
      expect(SERIES_MANAGER_STEP_CONFIG[step].descriptionKey).toBeTruthy();
    }
  });

  it('has correct initial step', () => {
    expect(SERIES_MANAGER_WIZARD.initialStep).toBe('dna');
  });

  it('has correct step order', () => {
    expect(SERIES_MANAGER_STEPS).toEqual(['dna', 'ideas', 'episodes']);
  });

  it('maps ideas step to generate-series-ideas usecase', () => {
    expect(seriesManagerStepToUseCase('ideas')).toBe('generate-series-ideas');
  });

  it('maps dna and episodes steps to null (no AI usecase)', () => {
    expect(seriesManagerStepToUseCase('dna')).toBeNull();
    expect(seriesManagerStepToUseCase('episodes')).toBeNull();
  });

  it('is registered in WIZARD_REGISTRY', () => {
    expect(WIZARD_REGISTRY.seriesManager).toBe(SERIES_MANAGER_WIZARD);
  });

  it('validates steps correctly', () => {
    expect(isValidStep('seriesManager', 'dna')).toBe(true);
    expect(isValidStep('seriesManager', 'ideas')).toBe(true);
    expect(isValidStep('seriesManager', 'episodes')).toBe(true);
    expect(isValidStep('seriesManager', 'nonexistent')).toBe(false);
  });

  it('navigates steps correctly', () => {
    expect(getNextStep(SERIES_MANAGER_WIZARD, 'dna')).toBe('ideas');
    expect(getNextStep(SERIES_MANAGER_WIZARD, 'ideas')).toBe('episodes');
    expect(getNextStep(SERIES_MANAGER_WIZARD, 'episodes')).toBeUndefined();
    expect(getPreviousStep(SERIES_MANAGER_WIZARD, 'dna')).toBeUndefined();
    expect(getPreviousStep(SERIES_MANAGER_WIZARD, 'ideas')).toBe('dna');
  });
});
