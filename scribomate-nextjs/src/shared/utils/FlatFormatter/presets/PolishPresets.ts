// src/shared/utils/FlatFormatter/presets/PolishPresets.ts
import { BasePreset } from './BasePreset';
import { PolishedPage } from './types/EntityTypes';
import { ProcessedPolishedPage } from './types/ProcessedEntityTypes';

export class PolishPreset extends BasePreset<PolishedPage, ProcessedPolishedPage> {
  constructor() {
    super('Polish');
  }

  protected preprocessEntity(polish: PolishedPage): ProcessedPolishedPage {
    // Truncate content for the LLM context (show an excerpt only)
    const contentPreview = polish.content.length > 200
      ? polish.content.substring(0, 200) + '...'
      : polish.content;

    return {
      'Titel': polish.title,
      'Basiert auf Entwurf': polish.basedOnDraft,
      'Inhalt (Auszug)': contentPreview
    };
  }
}

// Singleton instance for global use
export const polishPreset = new PolishPreset();