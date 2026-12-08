// src/shared/utils/FlatFormatter/presets/NarrativPresets.ts
import { BasePreset } from './BasePreset';
import { Narrative } from './types/EntityTypes';
import { ProcessedNarrativ } from './types/ProcessedEntityTypes';

export class NarrativPreset extends BasePreset<Narrative, ProcessedNarrativ> {
  constructor() {
    super('Narrativ');
  }

  protected preprocessEntity(narrative: Narrative): ProcessedNarrativ {
    return {
      'Name': narrative.name,
      'Beschreibung': narrative.description,
      'Erzähltechnik': narrative.narrativeTechnique,
      'Zeitliche Struktur': narrative.temporalStructure,
      'Perspektive': narrative.perspective,
      'Lesererfahrung': narrative.impact?.readerExperience || 'Keine angegeben',
      'Narrative Stärken': narrative.impact?.narrativeStrengths?.join(', ') || 'Keine angegeben',
      'Herausforderungen': narrative.impact?.challenges?.join(', ') || 'Keine angegeben',
      'Dialog Anteil': narrative.styleElements?.dialoguePortion || 'Keine angegeben',
      'Dialog Stil': narrative.styleElements?.dialogueStyle || 'Keine angegeben',
      'Sprachlicher Stil': narrative.styleElements?.linguisticStyle || 'Keine angegeben',
      'Satzkomplexität': narrative.styleElements?.sentenceComplexity || 'Keine angegeben',
      'Rhythmus': narrative.styleElements?.rhythm || 'Keine angegeben'
    };
  }
}

// Singleton Instance
export const narrativPreset = new NarrativPreset();
