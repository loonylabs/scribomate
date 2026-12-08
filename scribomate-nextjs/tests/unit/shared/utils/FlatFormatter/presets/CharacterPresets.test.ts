import { describe, it, expect } from 'vitest';
import { characterPreset } from '@/shared/utils/FlatFormatter/presets/CharacterPresets';
import { Character } from '@/shared/utils/FlatFormatter/presets/types/EntityTypes';

describe('CharacterPreset', () => {
  it('should correctly format a character with speakingStyle and individual relationships', () => {
    const character: Character = {
      name: 'Nova Lenz',
      description: 'Eine hochintelligente Schülerin.',
      appearance: 'Spacebuns, Tech-Hoodie.',
      strengths: ['Hacking', 'Logik'],
      weaknesses: ['Arroganz'],
      selfImage: 'Überlegene Beobachterin',
      specialty: 'Datenanalyse',
      speakingStyle: 'Kühl, präzise, technischer Jargon',
      relationships: {
        family: 'Beschützt ihren Bruder Leo.',
        friends: 'Keine klassischen Freunde.',
        rivals: 'Verachtet Manipulatoren.'
      }
    };

    const formatted = characterPreset.formatForLLM(character);

    // Check for new fields
    expect(formatted).toContain('Sprechstil: Kühl, präzise, technischer Jargon');
    expect(formatted).toContain('Beziehungen (Familie): Beschützt ihren Bruder Leo.');
    expect(formatted).toContain('Beziehungen (Freunde): Keine klassischen Freunde.');
    expect(formatted).toContain('Beziehungen (Rivalen): Verachtet Manipulatoren.');
    
    // Check for existing fields
    expect(formatted).toContain('Name: Nova Lenz');
    expect(formatted).toContain('Beschreibung: Eine hochintelligente Schülerin.');
  });

  it('should use default values when fields are missing', () => {
    const character: Character = {
      name: 'Unbekannter Held',
      description: 'Ein einfacher Charakter.'
    };

    const formatted = characterPreset.formatForLLM(character);

    expect(formatted).toContain('Sprechstil: Keine Angabe');
    expect(formatted).not.toContain('Beziehungen (');
  });
});