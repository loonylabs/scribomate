// src/shared/utils/FlatFormatter/presets/CompressionPresets.ts

import { BasePreset, FormatConfig, BaseEntity, ProcessedEntity } from './BasePreset';
import { FormatConfigurator } from '@loonylabs/llm-middleware';
import type { Character, Genre, Plot, Setting, Narrative, Audience } from './types/EntityTypes';

/**
 * Compression Level for context reduction
 */
export type CompressionLevel = 'low' | 'mid' | 'high';

/**
 * Base class for Compression Presets
 * Each entity type compression preset inherits from this and implements level-specific preprocessing
 */
export abstract class CompressionPresetBase<TEntity extends BaseEntity, TProcessed extends ProcessedEntity = ProcessedEntity> extends BasePreset<TEntity, TProcessed> {
  protected compressionLevel: CompressionLevel;

  constructor(entityTypeName: string, compressionLevel: CompressionLevel) {
    super(entityTypeName);
    this.compressionLevel = compressionLevel;
  }

  /**
   * Creates a simple, compact format for compression
   */
  protected createDefaultFormat(): FormatConfig {
    return new FormatConfigurator()
      .withFormat('separator')
      .withKeyValueSeparator(': ')
      .withSeparator(', ')
      .ignoreEmptyValues(true)
      .build();
  }

  /**
   * Each compression preset must implement level-specific preprocessing
   */
  protected abstract preprocessEntity(entity: TEntity): TProcessed;
}

/**
 * Character Compression Preset with level-specific preprocessing
 */
export class CharacterCompressionPreset extends CompressionPresetBase<Character, any> {
  constructor(level: CompressionLevel = 'mid') {
    super('Character', level);
  }

  protected preprocessEntity(character: Character): any {
    // Format strengths with bullet points
    let strengthsText = 'Keine';
    if (character.strengths && character.strengths.length > 0) {
      strengthsText = '\n' + character.strengths.map((s: string) => `    • ${s}`).join('\n');
    }

    // Format weaknesses with bullet points
    let weaknessesText = 'Keine';
    if (character.weaknesses && character.weaknesses.length > 0) {
      weaknessesText = '\n' + character.weaknesses.map((s: string) => `    • ${s}`).join('\n');
    }

    // Format relationships with nesting (indented)
    let relationshipsText = 'Keine';
    if (character.relationships) {
      const parts: string[] = [];
      if (character.relationships.family) {
        parts.push(`    Familie: ${character.relationships.family}`);
      }
      if (character.relationships.friends) {
        parts.push(`    Freunde: ${character.relationships.friends}`);
      }
      if (character.relationships.rivals) {
        parts.push(`    Rivalen: ${character.relationships.rivals}`);
      }
      if (parts.length > 0) {
        relationshipsText = '\n' + parts.join('\n');
      }
    }

    return {
      'Name': character.name,
      'Rolle': character.description || 'Keine Angabe',
      'Aussehen': character.appearance || 'Keine Angabe',
      'Stärken': strengthsText,
      'Schwächen': weaknessesText,
      'Motivation': character.selfImage || 'Keine Angabe',
      'Spezialität': character.specialty || 'Keine',
      'Sprechstil': character.speakingStyle || 'Keine',
      'Beziehungen': relationshipsText
    };
  }
}

/**
 * Genre Compression Preset
 */
export class GenreCompressionPreset extends CompressionPresetBase<Genre, any> {
  constructor(level: CompressionLevel = 'mid') {
    super('Genre', level);
  }

  protected preprocessEntity(genre: Genre): any {
    // Format core elements with bullet points
    let coreElementsText = 'Keine';
    if (genre.coreElements && genre.coreElements.length > 0) {
      coreElementsText = '\n' + genre.coreElements.map((k: string) => `    • ${k}`).join('\n');
    }

    return {
      'Name': genre.name,
      'Beschreibung': genre.description || 'Keine',
      'Kernelemente': coreElementsText
    };
  }
}

/**
 * Plot Compression Preset
 */
export class PlotCompressionPreset extends CompressionPresetBase<Plot, any> {
  constructor(level: CompressionLevel = 'mid') {
    super('Plot', level);
  }

  protected preprocessEntity(plot: Plot): any {
    // Format key moments with bullet points
    let keyMomentsText = 'Keine';
    if (plot.keyMoments && plot.keyMoments.length > 0) {
      keyMomentsText = '\n' + plot.keyMoments.map((m: string) => `    • ${m}`).join('\n');
    }

    return {
      'Name': plot.name,
      'Beschreibung': plot.description || 'Keine Angabe',
      'Schlüsselmomente': keyMomentsText
    };
  }
}

/**
 * Setting Compression Preset
 */
export class SettingCompressionPreset extends CompressionPresetBase<Setting, any> {
  constructor(level: CompressionLevel = 'mid') {
    super('Setting', level);
  }

  protected preprocessEntity(setting: Setting): any {
    // Format atmosphere with nesting
    let atmosphereText = 'Keine Angabe';
    if (setting.atmosphere) {
      const atm = setting.atmosphere;
      let result = `\n    Stimmung: ${atm.mood || 'Nicht definiert'}`;
      if (atm.sensoryDetails && atm.sensoryDetails.length > 0) {
        result += `\n    Sensorische Details: ${atm.sensoryDetails.join(', ')}`;
      }
      if (atm.thematicElements && atm.thematicElements.length > 0) {
        result += `\n    Thematische Elemente: ${atm.thematicElements.join(', ')}`;
      }
      atmosphereText = result;
    }

    return {
      'Name': setting.name,
      'Beschreibung': setting.description || 'Keine Angabe',
      'Ort': setting.location || 'Keine Angabe',
      'Zeit': setting.timePeriod || 'Keine Angabe',
      'Atmosphäre': atmosphereText
    };
  }
}

/**
 * Narrative Compression Preset
 */
export class NarrativeCompressionPreset extends CompressionPresetBase<Narrative, any> {
  constructor(level: CompressionLevel = 'mid') {
    super('Narrative', level);
  }

  protected preprocessEntity(narrative: Narrative): any {
    // Format impact with nesting
    let impactText = 'Keine Angabe';
    if (narrative.impact) {
      const impact = narrative.impact;
      let result = `\n    Lesererfahrung: ${impact.readerExperience || 'Nicht definiert'}`;
      if (impact.narrativeStrengths && impact.narrativeStrengths.length > 0) {
        result += `\n    Stärken: ${impact.narrativeStrengths.join(', ')}`;
      }
      if (impact.challenges && impact.challenges.length > 0) {
        result += `\n    Herausforderungen: ${impact.challenges.join(', ')}`;
      }
      impactText = result;
    }

    // Format style elements with nesting
    let styleText = 'Keine Angabe';
    if (narrative.styleElements) {
      const style = narrative.styleElements;
      const parts: string[] = [];
      if (style.dialoguePortion) parts.push(`    Dialog-Anteil: ${style.dialoguePortion}`);
      if (style.dialogueStyle) parts.push(`    Dialog-Stil: ${style.dialogueStyle}`);
      if (style.linguisticStyle) parts.push(`    Sprachlicher Stil: ${style.linguisticStyle}`);
      if (style.sentenceComplexity) parts.push(`    Satzkomplexität: ${style.sentenceComplexity}`);
      if (style.rhythm) parts.push(`    Rhythmus: ${style.rhythm}`);
      if (parts.length > 0) {
        styleText = '\n' + parts.join('\n');
      }
    }

    return {
      'Name': narrative.name,
      'Beschreibung': narrative.description || 'Keine Angabe',
      'Erzähltechnik': narrative.narrativeTechnique || 'Keine Angabe',
      'Zeitliche Struktur': narrative.temporalStructure || 'Keine Angabe',
      'Perspektive': narrative.perspective || 'Keine Angabe',
      'Wirkung': impactText,
      'Stilistische Elemente': styleText
    };
  }
}

/**
 * Audience Compression Preset
 */
export class AudienceCompressionPreset extends CompressionPresetBase<Audience, any> {
  constructor(level: CompressionLevel = 'mid') {
    super('Audience', level);
  }

  protected preprocessEntity(audience: Audience): any {
    // Format needs with bullet points
    let needsText = 'Keine';
    if (audience.needs && audience.needs.length > 0) {
      needsText = '\n' + audience.needs.map((b: string) => `    • ${b}`).join('\n');
    }

    // Format preferences with bullet points
    let preferencesText = 'Keine';
    if (audience.preferences && audience.preferences.length > 0) {
      preferencesText = '\n' + audience.preferences.map((v: string) => `    • ${v}`).join('\n');
    }

    // Format dislikes with bullet points
    let dislikesText = 'Keine';
    if (audience.dislikes && audience.dislikes.length > 0) {
      dislikesText = '\n' + audience.dislikes.map((a: string) => `    • ${a}`).join('\n');
    }

    // Format interests with bullet points
    let interestsText = 'Keine';
    if (audience.interests && audience.interests.length > 0) {
      interestsText = '\n' + audience.interests.map((i: string) => `    • ${i}`).join('\n');
    }

    return {
      'Name': audience.name,
      'Beschreibung': audience.description || 'Keine Angabe',
      'Übergeordnete Gruppe': audience.parentGroup || 'Keine Angabe',
      'Alter': audience.ageRange || 'Keine Angabe',
      'Bedürfnisse': needsText,
      'Vorlieben': preferencesText,
      'Abneigungen': dislikesText,
      'Intellekt': audience.intellectLevel || 'Keine Angabe',
      'Interessen': interestsText
    };
  }
}

/**
 * Factory function to create the correct compression preset instance
 */
export function getCompressionPreset(entityType: string, level: CompressionLevel): CompressionPresetBase<any, any> {
  switch (entityType.toLowerCase()) {
    case 'character':
      return new CharacterCompressionPreset(level);
    case 'genre':
      return new GenreCompressionPreset(level);
    case 'plot':
      return new PlotCompressionPreset(level);
    case 'setting':
      return new SettingCompressionPreset(level);
    case 'narrative':
      return new NarrativeCompressionPreset(level);
    case 'audience':
      return new AudienceCompressionPreset(level);
    default:
      throw new Error(`Unknown entity type for compression: ${entityType}`);
  }
}
