import { FormatConfigurator } from '@loonylabs/llm-middleware';
import { logger } from '@/lib/logging';

/**
 * Helper method to apply safety limits to content (used by currentDraft and currentPolish formatters)
 * @param content The content to check for length limits
 * @param contentType Type of content for logging ('currentDraft' | 'currentPolish')
 * @returns Content with safety limits applied (truncated if necessary)
 */
function applySafetyLimits(content: string, contentType: 'currentDraft' | 'currentPolish'): string {
  const MAX_RECOMMENDED_LENGTH = 15000; // ~3000-4000 tokens, ~5 pages of content
  const MAX_ABSOLUTE_LENGTH = 50000;   // Hard limit ~10-12k tokens to prevent context overflow

  if (content.length > MAX_RECOMMENDED_LENGTH) {
    logger.warn(`${contentType} content is very long`, {
      context: 'BookContextRequestParser',
      metadata: {
        contentLength: content.length,
        recommendedMax: MAX_RECOMMENDED_LENGTH,
        contentType
      }
    });

    if (content.length > MAX_ABSOLUTE_LENGTH) {
      logger.error(`${contentType} content exceeds absolute limit`, {
        context: 'BookContextRequestParser',
        metadata: {
          originalLength: content.length,
          truncatedTo: MAX_ABSOLUTE_LENGTH,
          contentType
        }
      });
      return content.substring(0, MAX_ABSOLUTE_LENGTH) + '\n\n[... CONTENT TRUNCATED DUE TO LENGTH ...]';
    }
  }

  return content;
}

/**
 * Format configurations for different entity types.
 * Uses English internal keys as per multilingual architecture.
 */
export const formatConfigs = {
  genre: new FormatConfigurator()
    .withFormat('numbered')
    .ignoreEmptyValues(true)
    .ignoreKeys('_id', 'id')
    .withEntryTitleKey('name')
    .withCustomFormatter('coreElements', (elements: string[]) => {
      if (!elements || elements.length === 0) return 'Keine Kernelemente';
      return '\n' + elements.map(el => `    • ${el}`).join('\n');
    })
    .build(),

  setting: new FormatConfigurator()
    .withFormat('numbered')
    .ignoreEmptyValues(true)
    .ignoreKeys('_id', 'id')
    .withEntryTitleKey('name')
    .withCustomFormatter('atmosphere', (atm: { mood?: string; sensoryDetails?: string[]; thematicElements?: string[] }) => {
      if (!atm) return 'Keine Atmosphäre definiert';
      let result = `\n    Stimmung: ${atm.mood || 'Nicht definiert'}`;
      if (atm.sensoryDetails && atm.sensoryDetails.length > 0) {
        result += `\n    Sensorische Details: ${atm.sensoryDetails.join(', ')}`;
      }
      if (atm.thematicElements && atm.thematicElements.length > 0) {
        result += `\n    Thematische Elemente: ${atm.thematicElements.join(', ')}`;
      }
      return result;
    })
    .build(),

  audience: new FormatConfigurator()
    .withFormat('numbered')
    .ignoreEmptyValues(true)
    .ignoreKeys('_id', 'id')
    .withEntryTitleKey('name')
    .withCustomFormatter('needs', (items: string[]) => items?.join(', ') || 'Keine')
    .withCustomFormatter('preferences', (items: string[]) => items?.join(', ') || 'Keine')
    .withCustomFormatter('dislikes', (items: string[]) => items?.join(', ') || 'Keine')
    .withCustomFormatter('interests', (items: string[]) => items?.join(', ') || 'Keine')
    .build(),

  plot: new FormatConfigurator()
    .withFormat('numbered')
    .ignoreEmptyValues(true)
    .ignoreKeys('_id', 'id')
    .withEntryTitleKey('name')
    .withCustomFormatter('keyMoments', (moments: string[]) => {
      if (!moments || moments.length === 0) return 'Keine Schlüsselmomente';
      return '\n' + moments.map(moment => `    • ${moment}`).join('\n');
    })
    .build(),

  narrative: new FormatConfigurator()
    .withFormat('numbered')
    .ignoreEmptyValues(true)
    .ignoreKeys('_id', 'id')
    .withEntryTitleKey('name')
    .withCustomFormatter('impact', (impact: { readerExperience?: string; narrativeStrengths?: string[]; challenges?: string[] }) => {
      if (!impact) return 'Keine Wirkung definiert';
      let result = `\n    Lesererfahrung: ${impact.readerExperience || 'Nicht definiert'}`;
      if (impact.narrativeStrengths && impact.narrativeStrengths.length > 0) {
        result += `\n    Stärken: ${impact.narrativeStrengths.join(', ')}`;
      }
      if (impact.challenges && impact.challenges.length > 0) {
        result += `\n    Herausforderungen: ${impact.challenges.join(', ')}`;
      }
      return result;
    })
    .build(),

  characters: new FormatConfigurator()
    .withFormat('numbered')
    .ignoreEmptyValues(true)
    .ignoreKeys('_id', 'id')
    .withEntryTitleKey('name')
    .withCustomFormatter('description', (description: string) =>
      description || 'Keine Beschreibung verfügbar'
    )
    .withCustomFormatter('appearance', (appearance: string) =>
      appearance ? `\n    Aussehen: ${appearance}` : ''
    )
    .withCustomFormatter('strengths', (items: string[]) => {
      if (!items || items.length === 0) return '';
      return `\n    Stärken: ${items.join(', ')}`;
    })
    .withCustomFormatter('weaknesses', (items: string[]) => {
      if (!items || items.length === 0) return '';
      return `\n    Schwächen: ${items.join(', ')}`;
    })
    .withCustomFormatter('selfImage', (selfImage: string) =>
      selfImage ? `\n    Selbstbild: ${selfImage}` : ''
    )
    .withCustomFormatter('specialty', (specialty: string) =>
      specialty ? `\n    Spezialität: ${specialty}` : ''
    )
    .withCustomFormatter('relationships', (relationships: { family?: string; friends?: string; rivals?: string }) => {
      if (!relationships) return '';
      const lines = [
        relationships.family ? `Familie: ${relationships.family}` : '',
        relationships.friends ? `Freunde: ${relationships.friends}` : '',
        relationships.rivals ? `Rivalen: ${relationships.rivals}` : ''
      ].filter(line => line);
      return lines.length > 0 ? '\n    Beziehungen:\n      ' + lines.join('\n      ') : '';
    })
    .build(),

  sections: new FormatConfigurator()
    .withFormat('numbered')
    .ignoreEmptyValues(true)
    .ignoreKeys('_id', 'id')
    .withEntryTitleKey('name')
    .build(),

  sectionBeat: new FormatConfigurator()
    .withFormat('sections')
    .ignoreEmptyValues(true)
    .ignoreKeys('id')
    .withCustomFormatter('characters', (chars: string[]) => chars?.join(', ') || 'Keine')
    .build(),

  pageDraft: new FormatConfigurator()
    .withFormat('sections')
    .ignoreEmptyValues(true)
    .ignoreKeys('id', 'basedOnSuggestion', 'generatedAt', 'basedOnBeat')
    .withCustomFormatter('content', (content: string) => {
      return content.length > 200 ? content.substring(0, 200) + '...' : content;
    })
    .build(),

  currentDraft: new FormatConfigurator()
    .withFormat('sections')
    .ignoreEmptyValues(true)
    .ignoreKeys('id', 'generatedAt', 'basedOnSuggestion', 'basedOnBeat')
    .withCustomFormatter('content', (content: string) => {
      return applySafetyLimits(content, 'currentDraft');
    })
    .build(),

  currentPolish: new FormatConfigurator()
    .withFormat('sections')
    .ignoreEmptyValues(true)
    .ignoreKeys('id', 'polishedAt', 'basedOnDraft', 'basedOnSuggestion')
    .withCustomFormatter('content', (content: string) => {
      return applySafetyLimits(content, 'currentPolish');
    })
    .build(),

  reflectionFeedback: new FormatConfigurator()
    .withFormat('numbered')
    .ignoreEmptyValues(true)
    .withCustomFormatter('styleIssues', (items: string[]) => {
      if (!items || items.length === 0) return 'Keine Stil-Probleme identifiziert';
      return '\n' + items.map((s, i) => `    ${i + 1}. ${s}`).join('\n');
    })
    .withCustomFormatter('repetitionIssues', (items: string[]) => {
      if (!items || items.length === 0) return 'Keine Wiederholungen identifiziert';
      return '\n' + items.map((s, i) => `    ${i + 1}. ${s}`).join('\n');
    })
    .withCustomFormatter('logicIssues', (items: string[]) => {
      if (!items || items.length === 0) return 'Keine Logik-Probleme identifiziert';
      return '\n' + items.map((s, i) => `    ${i + 1}. ${s}`).join('\n');
    })
    .withCustomFormatter('transitionQuality', (items: string[]) => {
      if (!items || items.length === 0) return 'Keine Bewertung der Übergänge';
      return '\n' + items.map((s, i) => `    ${i + 1}. ${s}`).join('\n');
    })
    .withCustomFormatter('suggestions', (items: string[]) => {
      if (!items || items.length === 0) return 'Keine Verbesserungsvorschläge';
      return '\n' + items.map((s, i) => `    ${i + 1}. ${s}`).join('\n');
    })
    .withCustomFormatter('strengths', (items: string[]) => {
      if (!items || items.length === 0) return 'Keine Stärken identifiziert';
      return '\n' + items.map((s, i) => `    ${i + 1}. ${s}`).join('\n');
    })
    .withCustomFormatter('improvements', (items: string[]) => {
      if (!items || items.length === 0) return 'Keine Verbesserungsbereiche identifiziert';
      return '\n' + items.map((s, i) => `    ${i + 1}. ${s}`).join('\n');
    })
    .build(),

  polishedPage: new FormatConfigurator()
    .withFormat('sections')
    .ignoreEmptyValues(true)
    .ignoreKeys('id', 'basedOnSuggestion', 'userPrompt', 'polishedAt')
    .withCustomFormatter('content', (content: string) => {
      return content.length > 200 ? content.substring(0, 200) + '...' : content;
    })
    .build()
};
