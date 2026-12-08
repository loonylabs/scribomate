// src/shared/utils/FlatFormatter/presets/StylePresets.ts
import { BasePreset } from './BasePreset';
import type { Style } from '@/types/ScribomateBookData';

/**
 * Processed Style type for LLM context formatting
 * Index signature added to satisfy ProcessedEntity constraint
 */
export interface ProcessedStyle {
  'Name': string;
  'Beschreibung': string;
  'Prosa-Stil': string;
  'Emotionaler Ton': string;
  'Satzstruktur': string;
  'Vokabular-Niveau': string;
  'Dialog-Stil': string;
  'Beschreibungs-Dichte': string;
  'Stil-Einflüsse': string;
  'Zu vermeiden': string;
  [key: string]: string | number | boolean;
}

export class StylePreset extends BasePreset<Style, ProcessedStyle> {
  constructor() {
    super('Schreibstil');
  }

  protected preprocessEntity(style: Style): ProcessedStyle {
    return {
      'Name': style.name,
      'Beschreibung': style.description,
      'Prosa-Stil': style.proseStyle || 'Nicht definiert',
      'Emotionaler Ton': Array.isArray(style.tone) ? style.tone.join(', ') : (style.tone || 'Nicht definiert'),
      'Satzstruktur': style.sentenceStructure || 'Nicht definiert',
      'Vokabular-Niveau': style.vocabularyLevel || 'Nicht definiert',
      'Dialog-Stil': style.dialogueStyle || 'Nicht definiert',
      'Beschreibungs-Dichte': style.descriptionDensity || 'Nicht definiert',
      'Stil-Einflüsse': style.styleInfluences || 'Keine angegeben',
      'Zu vermeiden': style.avoidances || 'Keine angegeben',
    };
  }
}

// Singleton Instance
export const stylePreset = new StylePreset();
