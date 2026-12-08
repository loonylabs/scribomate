// src/shared/utils/FlatFormatter/presets/SettingPresets.ts
import { BasePreset } from './BasePreset';
import { Setting } from './types/EntityTypes';
import { ProcessedSetting } from './types/ProcessedEntityTypes';

export class SettingPreset extends BasePreset<Setting, ProcessedSetting> {
  constructor() {
    super('Setting');
  }

  protected preprocessEntity(setting: Setting): ProcessedSetting {
    return {
      'Name': setting.name,
      'Beschreibung': setting.description,
      'Ort': setting.location || '',
      'Zeit': setting.timePeriod || '',
      'Stimmung': setting.atmosphere?.mood || 'Keine angegeben',
      'Sensorische Details': setting.atmosphere?.sensoryDetails?.join(', ') || 'Keine angegeben',
      'Thematische Elemente': setting.atmosphere?.thematicElements?.join(', ') || 'Keine angegeben',
      'Kernelemente': (setting.location || '') + ', ' + (setting.timePeriod || '')
    };
  }
}

// Singleton Instance
export const settingPreset = new SettingPreset();
