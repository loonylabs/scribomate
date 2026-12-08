// src/shared/utils/FlatFormatter/presets/AudiencePresets.ts
import { BasePreset } from './BasePreset';
import { Audience } from './types/EntityTypes';
import { ProcessedAudience } from './types/ProcessedEntityTypes';

export class AudiencePreset extends BasePreset<Audience, ProcessedAudience> {
  constructor() {
    super('Zielgruppe');
  }

  protected preprocessEntity(audience: Audience): ProcessedAudience {
    return {
      'Name': audience.name,
      'Beschreibung': audience.description,
      'Übergeordnete Gruppe': audience.parentGroup || '',
      'Alter': audience.ageRange || '',
      'Bedürfnisse': audience.needs?.join(', ') || 'Keine angegeben',
      'Vorlieben': audience.preferences?.join(', ') || 'Keine angegeben',
      'Abneigungen': audience.dislikes?.join(', ') || 'Keine angegeben',
      'Intellekt': audience.intellectLevel || '',
      'Interessen': audience.interests?.join(', ') || 'Keine angegeben'
    };
  }
}

// Singleton Instance
export const audiencePreset = new AudiencePreset();
