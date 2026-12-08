// src/shared/utils/FlatFormatter/presets/BeatPresets.ts
import { BasePreset } from './BasePreset';
import { SectionBeat } from './types/EntityTypes';
import { ProcessedSectionBeat } from './types/ProcessedEntityTypes';

export class BeatPreset extends BasePreset<SectionBeat, ProcessedSectionBeat> {
  constructor() {
    super('Beat');
  }

  protected preprocessEntity(beat: SectionBeat): ProcessedSectionBeat {
    // Format content bullets as bulleted list
    const formattedBullets = beat.contentBullets && beat.contentBullets.length > 0
      ? beat.contentBullets.map(bullet => `• ${bullet}`).join('\n')
      : 'Keine Inhalte definiert';

    return {
      'Ziel': beat.goal,
      'Konflikt': beat.conflict,
      'Wendung': beat.turn,
      'Inhalte': formattedBullets,
      ...(beat.transition && { 'Übergang': beat.transition }),
      ...(beat.location && { 'Schauplatz': beat.location }),
      ...(beat.characters && beat.characters.length > 0 && {
        'Charaktere': beat.characters.join(', ')
      })
    };
  }
}

// Singleton instance for global use
export const beatPreset = new BeatPreset();
