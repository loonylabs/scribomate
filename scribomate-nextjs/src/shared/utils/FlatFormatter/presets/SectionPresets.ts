// src/shared/utils/FlatFormatter/presets/SectionPresets.ts
import { BasePreset } from './BasePreset';
import { Section, SectionWithNumber } from './types/EntityTypes';
import { ProcessedSection } from './types/ProcessedEntityTypes';

export class SectionPreset extends BasePreset<Section | SectionWithNumber, ProcessedSection> {
  constructor() {
    super('Section');
  }

  protected preprocessEntity(section: Section | SectionWithNumber): ProcessedSection {
    const sectionWithNr = section as SectionWithNumber;
    return {
      'Name': section.name,
      'Beschreibung': section.description,
      ...(sectionWithNr.sectionNr !== undefined && { 'Nr': sectionWithNr.sectionNr })
    };
  }
}

// Singleton Instance
export const sectionPreset = new SectionPreset();
