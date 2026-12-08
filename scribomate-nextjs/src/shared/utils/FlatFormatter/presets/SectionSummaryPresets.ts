// src/shared/utils/FlatFormatter/presets/SectionSummaryPresets.ts
import { FormatConfigurator } from '@loonylabs/llm-middleware';
import { BasePreset, FormatConfig } from './BasePreset';
import { SectionSummary } from './types/EntityTypes';
import { ProcessedSectionSummary } from './types/ProcessedEntityTypes';

export class SectionSummaryPreset extends BasePreset<SectionSummary, ProcessedSectionSummary> {
  constructor() {
    super('SectionSummary');
  }

  protected preprocessEntity(summary: SectionSummary): ProcessedSectionSummary {
    // Use the section name; fall back to "Section <nr>" when it is empty
    const displayName = summary.sectionName || `Section ${summary.sectionNr}`;

    // Format specificDetails array to string
    const specificDetailsStr = Array.isArray(summary.specificDetails)
      ? summary.specificDetails.join('; ')
      : summary.specificDetails || '';

    return {
      'Section Nr': summary.sectionNr,
      'Section Name': displayName,
      'Zeitrahmen': summary.timeframe || 'Nicht angegeben',
      'Handlungsfortschritt': summary.plotProgression || 'Nicht angegeben',
      'Charaktere': summary.characters?.join(', ') || 'Keine Charaktere',
      'Schauplätze': summary.locations?.join(', ') || 'Keine Schauplätze',
      'Neue Informationen': summary.newInformation || 'Keine neuen Informationen',
      'Wichtige Details': summary.importantDetails || 'Keine Details',
      'Kontinuitätshinweise': summary.continuityNotes || 'Keine Hinweise',
      'Stimmung': summary.mood || 'Nicht angegeben',
      'Spezifische Details': this.truncateText(specificDetailsStr, 200) || 'Keine Details',
      'Offene Fragen': summary.openQuestions?.join('; ') || 'Keine Fragen',
      'Zustand am Ende': summary.endState || 'Nicht angegeben'
    };
  }

  private truncateText(text: string, maxLength: number): string {
    if (!text || text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
  }

  protected createDefaultFormat(): FormatConfig {
    return new FormatConfigurator()
      .withFormat('sections')
      .withItemPrefix('=== SECTION-ZUSAMMENFASSUNG')
      .withItemSuffix('===')
      .withEntryTitleKey('Section Name')
      .withEntryTitleAsPrefix(false)
      .ignoreEmptyValues(true)
      .withKeyValueSeparator(': ')
      .withCustomFormatter('Charaktere', (value: string) => {
        if (!value || value === 'Keine Charaktere') return value;
        const characters = value.split(', ');
        return characters.join(', ');
      })
      .withCustomFormatter('Schauplätze', (value: string) => {
        if (!value || value === 'Keine Schauplätze') return value;
        const locations = value.split(', ');
        return locations.join(', ');
      })
      .withCustomFormatter('Offene Fragen', (value: string) => {
        if (!value || value === 'Keine Fragen') return value;
        const questions = value.split('; ');
        return '\n    • ' + questions.join('\n    • ');
      })
      .build();
  }

  // Compact format for lists of previous sections
  public createCompactFormat(): FormatConfig {
    return new FormatConfigurator()
      .withFormat('numbered')
      .withEntryTitleKey('Section Name')
      .withEntryTitleAsPrefix(true)
      .ignoreEmptyValues(true)
      .ignoreKeys('Spezifische Details', 'Kontinuitätshinweise', 'Wichtige Details')
      .withKeyValueSeparator(': ')
      .withCustomFormatter('Charaktere', (value: string) => {
        if (!value || value === 'Keine Charaktere') return value;
        const characters = value.split(', ');
        return characters.length > 3 ?
          `${characters.slice(0, 3).join(', ')} und ${characters.length - 3} weitere` :
          value;
      })
      .withCustomFormatter('Handlungsfortschritt', (value: string) => {
        // Shorten the plot progression for the compact view
        if (!value || value.length <= 150) return value;
        return value.substring(0, 147) + '...';
      })
      .build();
  }

  // Special format for single objects
  protected getSingleObjectFormat(): FormatConfig | null {
    return new FormatConfigurator()
      .withFormat('sections')
      .withItemPrefix('=== SECTION-ZUSAMMENFASSUNG')
      .withItemSuffix('===')
      .withEntryTitleKey('Section Name')
      .withEntryTitleAsPrefix(false)
      .ignoreEmptyValues(true)
      .withKeyValueSeparator(': ')
      .build();
  }

  // Formats only summaries that have data
  public formatOnlyWithData(
    summaries: SectionSummary | SectionSummary[],
    header?: string,
    format?: FormatConfig
  ): string {
    const summariesArray = Array.isArray(summaries) ? summaries : [summaries];
    const summariesWithData = summariesArray.filter(s => s.hasData);

    if (summariesWithData.length === 0) {
      return header ? `${header}\nKeine Section-Zusammenfassungen mit Daten verfügbar.` : 'Keine Section-Zusammenfassungen mit Daten verfügbar.';
    }

    return this.formatForLLM(summariesWithData, header, format);
  }
}

export const sectionSummaryPreset = new SectionSummaryPreset();
