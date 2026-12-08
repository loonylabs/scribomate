/**
 * Model Config Types Unit Tests
 * Tests for temperature presets and helper functions
 */

import { describe, it, expect } from 'vitest';
import {
  getTemperaturePreset,
  getTemperaturePresetIndex,
  TEMPERATURE_PRESETS,
  TEMPERATURE_PRESET_ORDER,
  DEFAULT_TEMPERATURE_CONFIG,
  DEFAULT_TEMPERATURE_PRESETS_CONFIG,
} from '@/shared/types/model-config.types';

describe('Temperature Presets', () => {
  describe('TEMPERATURE_PRESETS', () => {
    it('has correct values for each preset', () => {
      expect(TEMPERATURE_PRESETS.balanced.value).toBe(0.7);
      expect(TEMPERATURE_PRESETS.creative.value).toBe(1.0);
      expect(TEMPERATURE_PRESETS.wild.value).toBe(1.3);
    });

    it('has labels for each preset', () => {
      expect(TEMPERATURE_PRESETS.balanced.label).toBe('Balanced');
      expect(TEMPERATURE_PRESETS.creative.label).toBe('Creative');
      expect(TEMPERATURE_PRESETS.wild.label).toBe('Wild');
    });

    it('has German labels for each preset', () => {
      expect(TEMPERATURE_PRESETS.balanced.labelDe).toBe('Ausgewogen');
      expect(TEMPERATURE_PRESETS.creative.labelDe).toBe('Kreativ');
      expect(TEMPERATURE_PRESETS.wild.labelDe).toBe('Wild');
    });
  });

  describe('TEMPERATURE_PRESET_ORDER', () => {
    it('has correct order of presets', () => {
      expect(TEMPERATURE_PRESET_ORDER).toEqual(['balanced', 'creative', 'wild']);
    });

    it('has 3 presets', () => {
      expect(TEMPERATURE_PRESET_ORDER.length).toBe(3);
    });
  });

  describe('getTemperaturePreset', () => {
    it('returns balanced for low and medium temperature values', () => {
      expect(getTemperaturePreset(0)).toBe('balanced');
      expect(getTemperaturePreset(0.3)).toBe('balanced');
      expect(getTemperaturePreset(0.7)).toBe('balanced');
      expect(getTemperaturePreset(0.85)).toBe('balanced');
    });

    it('returns creative for medium-high temperature values', () => {
      expect(getTemperaturePreset(0.9)).toBe('creative');
      expect(getTemperaturePreset(1.0)).toBe('creative');
      expect(getTemperaturePreset(1.15)).toBe('creative');
    });

    it('returns wild for high temperature values', () => {
      expect(getTemperaturePreset(1.2)).toBe('wild');
      expect(getTemperaturePreset(1.3)).toBe('wild');
      expect(getTemperaturePreset(1.5)).toBe('wild');
      expect(getTemperaturePreset(2.0)).toBe('wild');
    });
  });

  describe('getTemperaturePresetIndex', () => {
    it('returns correct index for each preset', () => {
      expect(getTemperaturePresetIndex(0.7)).toBe(0); // balanced
      expect(getTemperaturePresetIndex(1.0)).toBe(1); // creative
      expect(getTemperaturePresetIndex(1.3)).toBe(2); // wild
    });

    it('snaps to nearest preset', () => {
      expect(getTemperaturePresetIndex(0.5)).toBe(0); // snaps to balanced
      expect(getTemperaturePresetIndex(0.95)).toBe(1); // snaps to creative
      expect(getTemperaturePresetIndex(1.5)).toBe(2); // snaps to wild
    });
  });

  describe('DEFAULT_TEMPERATURE_CONFIG', () => {
    it('has correct default values', () => {
      expect(DEFAULT_TEMPERATURE_CONFIG.default).toBe(0.7);
      expect(DEFAULT_TEMPERATURE_CONFIG.min).toBe(0.0);
      expect(DEFAULT_TEMPERATURE_CONFIG.max).toBe(2.0);
    });
  });

  describe('DEFAULT_TEMPERATURE_PRESETS_CONFIG', () => {
    it('has correct preset values matching TEMPERATURE_PRESETS', () => {
      expect(DEFAULT_TEMPERATURE_PRESETS_CONFIG.balanced).toBe(0.7);
      expect(DEFAULT_TEMPERATURE_PRESETS_CONFIG.creative).toBe(1.0);
      expect(DEFAULT_TEMPERATURE_PRESETS_CONFIG.wild).toBe(1.3);
    });

    it('matches values in TEMPERATURE_PRESETS', () => {
      expect(DEFAULT_TEMPERATURE_PRESETS_CONFIG.balanced).toBe(TEMPERATURE_PRESETS.balanced.value);
      expect(DEFAULT_TEMPERATURE_PRESETS_CONFIG.creative).toBe(TEMPERATURE_PRESETS.creative.value);
      expect(DEFAULT_TEMPERATURE_PRESETS_CONFIG.wild).toBe(TEMPERATURE_PRESETS.wild.value);
    });
  });

  describe('DEFAULT_TEMPERATURE_CONFIG with presets', () => {
    it('includes presets in default config', () => {
      expect(DEFAULT_TEMPERATURE_CONFIG.presets).toBeDefined();
      expect(DEFAULT_TEMPERATURE_CONFIG.presets).toEqual(DEFAULT_TEMPERATURE_PRESETS_CONFIG);
    });
  });
});

