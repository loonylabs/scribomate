// src/shared/utils/FlatFormatter/presets/PlotPresets.ts
import { BasePreset } from './BasePreset';
import { Plot } from './types/EntityTypes';
import { ProcessedPlot } from './types/ProcessedEntityTypes';

export class PlotPreset extends BasePreset<Plot, ProcessedPlot> {
  constructor() {
    super('Plot');
  }

  protected preprocessEntity(plot: Plot): ProcessedPlot {
    return {
      'Name': plot.name,
      'Beschreibung': plot.description,
      'Schlüsselmomente': plot.keyMoments?.join(', ') || 'Keine angegeben'
    };
  }
}

// Singleton Instance
export const plotPreset = new PlotPreset();
