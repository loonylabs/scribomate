import { describe, it, expect } from 'vitest';
import { CharacterCompressionPreset } from '@/shared/utils/FlatFormatter/presets/CompressionPresets';
import { Character } from '@/shared/utils/FlatFormatter/presets/types/EntityTypes';

describe('CharacterCompressionPreset', () => {
  it('should correctly compress a character with speakingStyle', () => {
    const character: Character = {
      name: 'Nova Lenz',
      description: 'Eine hochintelligente Schülerin.',
      speakingStyle: 'Kühl, präzise'
    };

    const preset = new CharacterCompressionPreset('mid');
    const formatted = preset.formatForLLM(character);

    expect(formatted).toContain('Sprechstil: Kühl, präzise');
    expect(formatted).toContain('Name: Nova Lenz');
  });

  it('should use default value for speakingStyle when missing', () => {
    const character: Character = {
      name: 'Nova Lenz',
      description: 'Eine hochintelligente Schülerin.'
    };

    const preset = new CharacterCompressionPreset('mid');
    const formatted = preset.formatForLLM(character);

    expect(formatted).toContain('Sprechstil: Keine');
  });
});