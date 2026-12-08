// src/shared/utils/FlatFormatter/presets/DraftPresets.ts
import { BasePreset } from './BasePreset';
import { PageDraft } from './types/EntityTypes';
import { ProcessedPageDraft } from './types/ProcessedEntityTypes';

export class DraftPreset extends BasePreset<PageDraft, ProcessedPageDraft> {
  constructor() {
    super('Draft');
  }

  protected preprocessEntity(draft: PageDraft): ProcessedPageDraft {
    // Truncate content for the LLM context (show an excerpt only)
    const contentPreview = draft.content.length > 200
      ? draft.content.substring(0, 200) + '...'
      : draft.content;

    // Legacy field: basedOnBeat was removed from interface but may exist in old data
    const draftWithLegacy = draft as PageDraft & { basedOnBeat?: string };

    return {
      'Titel': draft.title,
      'Ansatz': draft.approach,
      'Basiert auf Beat': draftWithLegacy.basedOnBeat || 'Nicht spezifiziert',
      'Inhalt (Auszug)': contentPreview
    };
  }
}

// Singleton instance for global use
export const draftPreset = new DraftPreset();