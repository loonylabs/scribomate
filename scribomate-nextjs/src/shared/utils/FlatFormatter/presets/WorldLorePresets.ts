// src/shared/utils/FlatFormatter/presets/WorldLorePresets.ts
import { BasePreset, FormatConfig } from './BasePreset';
import { FormatConfigurator } from '@loonylabs/llm-middleware';
import type { WorldLore, LoreRule, LorePlace } from '@/types/world-lore.types';

// Processed interface for WorldLore
// All fields are dynamically added based on available data
export interface ProcessedWorldLore {
  [key: string]: string | number | boolean;
}

export class WorldLorePreset extends BasePreset<WorldLore, ProcessedWorldLore> {
  constructor() {
    super('WorldLore');
  }

  protected createDefaultFormat(): FormatConfig {
    return new FormatConfigurator()
      .withFormat('sections')
      .withKeyValueSeparator(': ')
      .ignoreEmptyValues(true)
      .build();
  }

  protected preprocessEntity(worldLore: WorldLore): ProcessedWorldLore {
    const result: ProcessedWorldLore = {};

    // Add premise (required field)
    result['Welt-Prämisse'] = worldLore.premise || 'Nicht definiert';

    // Format rules (only if present)
    if (worldLore.rules && worldLore.rules.length > 0) {
      result['Regeln'] = this.formatRules(worldLore.rules);
    }

    // Format places (only if present)
    if (worldLore.places && worldLore.places.length > 0) {
      result['Orte'] = this.formatPlaces(worldLore.places);
    }

    // Format naming conventions (only if present)
    if (worldLore.namingConventions?.characters) {
      result['Charakternamen'] = worldLore.namingConventions.characters;
    }
    if (worldLore.namingConventions?.places) {
      result['Ortsnamen'] = worldLore.namingConventions.places;
    }

    return result;
  }

  private formatRules(rules: LoreRule[]): string {
    return rules.map(r => {
      const immutableFlag = r.immutable ? ' [unveränderlich]' : '';
      return `- ${r.rule} (${r.category}${immutableFlag})`;
    }).join('\n');
  }

  private formatPlaces(places: LorePlace[]): string {
    return places.map(p => `- ${p.name}: ${p.description}`).join('\n');
  }
}

// Singleton Instance
export const worldLorePreset = new WorldLorePreset();
