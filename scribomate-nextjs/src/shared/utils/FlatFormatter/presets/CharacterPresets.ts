// src/shared/utils/FlatFormatter/presets/CharacterPresets.ts
import { BasePreset } from './BasePreset';
import { Character } from './types/EntityTypes';
import { ProcessedCharacter } from './types/ProcessedEntityTypes';

export class CharacterPreset extends BasePreset<Character, ProcessedCharacter> {
  constructor() {
    super('Character');
  }

  protected preprocessEntity(character: Character): ProcessedCharacter {
    const processed: any = {
      'Name': character.name || 'Unbekannt',
      'Beschreibung': character.description || 'Keine Beschreibung',
      'Aussehen': character.appearance || 'Keine Beschreibung',
      'Stärken': character.strengths?.join(', ') || 'Keine angegeben',
      'Schwächen': character.weaknesses?.join(', ') || 'Keine angegeben',
      'Selbstbild': character.selfImage || 'Nicht definiert',
      'Spezialität': character.specialty || 'Keine Spezialität',
      'Sprechstil': character.speakingStyle || 'Keine Angabe'
    };

    // Format relationships as individual fields if they exist
    if (character.relationships) {
      if (character.relationships.family) {
        processed['Beziehungen (Familie)'] = character.relationships.family;
      }
      if (character.relationships.friends) {
        processed['Beziehungen (Freunde)'] = character.relationships.friends;
      }
      if (character.relationships.rivals) {
        processed['Beziehungen (Rivalen)'] = character.relationships.rivals;
      }
    }

    return processed;
  }
}

// Singleton Instance
export const characterPreset = new CharacterPreset();
