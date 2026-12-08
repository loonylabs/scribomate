/**
 * GenerateWhiteboardStoryConceptUseCase Unit Tests
 *
 * Tests the concept generation use case logic without API calls.
 * Uses importOriginal pattern to preserve all middleware exports.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the base class execute method - using importOriginal to preserve all exports
vi.mock('@loonylabs/llm-middleware', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@loonylabs/llm-middleware')>();
  return {
    ...actual,
    BaseAIUseCase: class {
      modelConfig = { name: 'test-model' };
      async execute() {
        return {};
      }
    },
  };
});

// Mock model config
vi.mock('@/shared/config/models.config', () => ({
  getModelConfig: vi.fn(() => ({
    name: 'test-model',
    baseUrl: 'https://test.api',
    temperature: 0.7,
  })),
}));

// Mock model config cache
vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(() => Promise.resolve({})),
  getCostCalculatorCached: vi.fn(() =>
    Promise.resolve({
      calculateLLMCost: vi.fn(() => Promise.resolve({ totalCostDollars: 0.001 })),
    })
  ),
}));

// Import after mocks are set up
import { GenerateWhiteboardStoryConceptUseCase } from '@/usecases/ai-usecases/whiteboard/generate-story-concept.usecase';
import type { WhiteboardStoryConcept } from '@/shared/types/whiteboard-story.types';

describe('GenerateWhiteboardStoryConceptUseCase', () => {
  let useCase: GenerateWhiteboardStoryConceptUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new GenerateWhiteboardStoryConceptUseCase();
  });

  describe('createResult', () => {
    const validConcept: WhiteboardStoryConcept = {
      title: 'Der magische Wald',
      genre: {
        name: 'Kinderbuch-Fantasy',
        description: 'Magisches Abenteuer mit sprechenden Tieren, kindgerecht erzählt',
      },
      plot: {
        premise: 'Ein Mädchen entdeckt einen geheimen Wald hinter ihrem Haus, in dem Tiere sprechen können.',
        keyMoments: [
          'Emma findet die versteckte Pforte',
          'Felix der Fuchs erscheint zum ersten Mal',
          'Olivia die Eule warnt vor der dunklen Bedrohung',
          'Gemeinsam retten sie den Wald',
        ],
      },
      sections: [
        { index: 0, title: 'Die Entdeckung', outline: 'Emma findet die versteckte Pforte zum Wald.' },
        { index: 1, title: 'Neue Freunde', outline: 'Sie trifft den weisen Fuchs und die schüchterne Eule.' },
        { index: 2, title: 'Das Abenteuer', outline: 'Gemeinsam müssen sie den Wald vor einer Bedrohung retten.' },
        { index: 3, title: 'Der Sieg', outline: 'Mit Mut und Freundschaft gelingt es ihnen.' },
      ],
      setting: {
        name: 'Der verzauberte Wald',
        description: 'Ein magischer Wald voller leuchtender Pilze und sprechender Tiere',
        atmosphere: 'Geheimnisvoll aber freundlich',
      },
      narrativeStyle: {
        tone: 'Abenteuerlich und herzerwärmend',
        perspective: 'Personaler Erzähler aus Emmas Sicht',
        narrativeTechnique: 'Linear chronologisch',
        temporalStructure: 'Chronologisch durchgehend',
        tense: 'Präteritum',
        linguisticStyle: 'kindgerecht-direkt, bildhaft',
        sentenceComplexity: 'kurze, klare Sätze',
      },
      writingGuidance: {
        descriptionDensity: 'sparsam, dialogtragend',
        avoidances: 'keine Klischees, keine düsteren Elemente, kein Kitsch',
      },
      mainCharacter: {
        name: 'Emma',
        description: 'Ein neugieriges 10-jähriges Mädchen mit wilden Locken',
        traits: ['neugierig', 'mutig', 'freundlich'],
        speakingStyle: 'kindlich-fragend, voller Begeisterung',
      },
      supportingCharacters: [
        {
          name: 'Felix der Fuchs',
          role: 'Weiser Ratgeber',
          description: 'Ein alter Fuchs mit silbernem Fell und ruhigen Augen',
          traits: ['weise', 'geduldig'],
          speakingStyle: 'ruhig und bedacht, gelegentlich mit Sprichwörtern',
        },
        {
          name: 'Olivia die Eule',
          role: 'Schüchterne Heldin',
          description: 'Eine kleine Eule mit großen runden Augen',
          traits: ['schüchtern', 'klug'],
          speakingStyle: 'leise, oft fragend',
        },
      ],
    };

    it('parses valid JSON response correctly', () => {
      const validResponse = JSON.stringify(validConcept);

      // Access protected method via type assertion
      const result = (useCase as any).createResult(validResponse, 'test-prompt');

      expect(result.concept).toBeDefined();
      expect(result.concept.title).toBe('Der magische Wald');
      expect(result.concept.sections).toHaveLength(4);
      expect(result.concept.mainCharacter.name).toBe('Emma');
      expect(result.concept.supportingCharacters).toHaveLength(2);
      expect(result.concept.setting.name).toBe('Der verzauberte Wald');
      expect(result.concept.narrativeStyle.tone).toBe('Abenteuerlich und herzerwärmend');
      expect(result.concept.plot.keyMoments).toHaveLength(4);
      expect(result.concept.genre.name).toBe('Kinderbuch-Fantasy');
    });

    it('handles JSON wrapped in markdown code blocks', () => {
      const wrappedResponse = '```json\n' + JSON.stringify(validConcept) + '\n```';

      const result = (useCase as any).createResult(wrappedResponse, 'test-prompt');

      expect(result.concept.title).toBe('Der magische Wald');
      expect(result.concept.sections).toHaveLength(4);
    });

    it('normalizes section indices when missing', () => {
      const conceptWithoutIndices = {
        ...validConcept,
        sections: [
          { title: 'Section 1', outline: 'Outline 1' },
          { title: 'Section 2', outline: 'Outline 2' },
          { title: 'Section 3', outline: 'Outline 3' },
        ],
      };

      const result = (useCase as any).createResult(JSON.stringify(conceptWithoutIndices), 'test-prompt');

      expect(result.concept.sections[0].index).toBe(0);
      expect(result.concept.sections[1].index).toBe(1);
      expect(result.concept.sections[2].index).toBe(2);
    });

    it('accepts empty supportingCharacters array (solo-protagonist story)', () => {
      const conceptWithEmptySupporting = {
        ...validConcept,
        supportingCharacters: [],
      };

      const result = (useCase as any).createResult(JSON.stringify(conceptWithEmptySupporting), 'test-prompt');

      expect(result.concept.supportingCharacters).toEqual([]);
    });

    it('throws error when title is missing', () => {
      const invalidConcept = { ...validConcept, title: undefined };

      expect(() => {
        (useCase as any).createResult(JSON.stringify(invalidConcept), 'test-prompt');
      }).toThrow('Invalid concept structure');
    });

    it('throws error when sections are missing', () => {
      const invalidConcept = { ...validConcept, sections: [] };

      expect(() => {
        (useCase as any).createResult(JSON.stringify(invalidConcept), 'test-prompt');
      }).toThrow('Invalid concept structure');
    });

    it('throws error when mainCharacter is missing', () => {
      const invalidConcept = { ...validConcept, mainCharacter: undefined };

      expect(() => {
        (useCase as any).createResult(JSON.stringify(invalidConcept), 'test-prompt');
      }).toThrow('Invalid concept structure');
    });

    it('throws error when keyMoments is missing', () => {
      const invalidConcept = { ...validConcept, plot: { ...validConcept.plot, keyMoments: [] } };

      expect(() => {
        (useCase as any).createResult(JSON.stringify(invalidConcept), 'test-prompt');
      }).toThrow('Invalid concept structure');
    });

    it('throws error when narrativeStyle.tense is missing', () => {
      const invalidConcept = {
        ...validConcept,
        narrativeStyle: { ...validConcept.narrativeStyle, tense: '' },
      };

      expect(() => {
        (useCase as any).createResult(JSON.stringify(invalidConcept), 'test-prompt');
      }).toThrow('Invalid concept structure');
    });

    it('throws error on parse error', () => {
      const invalidResponse = 'This is not valid JSON';

      expect(() => {
        (useCase as any).createResult(invalidResponse, 'test-prompt');
      }).toThrow('Failed to parse');
    });

    it('preserves model and prompt info in result', () => {
      const result = (useCase as any).createResult(JSON.stringify(validConcept), 'test-prompt-used');

      expect(result.usedPrompt).toBe('test-prompt-used');
      expect(result.generatedContent).toBe(JSON.stringify(validConcept));
    });
  });

  describe('getSystemMessage', () => {
    it('returns German system message by default', () => {
      (useCase as any)._currentLocale = 'de';
      const systemMessage = (useCase as any).getSystemMessage();

      expect(systemMessage).toContain('erfahrener Autor');
      expect(systemMessage).toContain('Story-Architekt');
    });

    it('returns English system message for en locale', () => {
      (useCase as any)._currentLocale = 'en';
      const systemMessage = (useCase as any).getSystemMessage();

      expect(systemMessage).toContain('experienced author');
      expect(systemMessage).toContain('story architect');
    });

    it('includes book type guidance when provided', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentBookType = 'childrens_book';

      const systemMessage = (useCase as any).getSystemMessage({
        prompt: { bookType: 'childrens_book' },
      });

      expect(systemMessage).toContain('KINDERBUCH');
    });

    it('includes age-specific guidance for childrens book with age group', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentBookType = 'childrens_book';

      const systemMessage = (useCase as any).getSystemMessage({
        prompt: { bookType: 'childrens_book', targetAgeGroup: '7-8' },
      });

      expect(systemMessage).toContain('ERSTLESEBUCH');
      expect(systemMessage).toContain('7-8');
    });
  });

  describe('getUserTemplate', () => {
    it('builds user message with conversation history', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        conversationHistory: [
          { role: 'user', content: 'Ich möchte eine Geschichte über einen Drachen schreiben.' },
          { role: 'assistant', content: 'Ein Drache klingt spannend! Was für eine Art Drache?' },
        ],
        sectionCount: 5,
        bookType: 'childrens_book',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('NUTZER: Ich möchte eine Geschichte');
      expect(result).toContain('ASSISTENT: Ein Drache klingt');
      expect(result).toContain('exakt 5');
      expect(result).toContain('Kinderbuch');
    });

    it('uses correct section count for 3 sections', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        conversationHistory: [{ role: 'user', content: 'Test' }],
        sectionCount: 3,
        bookType: 'novel',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('exakt 3');
    });

    it('uses correct section count for 7 sections', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        conversationHistory: [{ role: 'user', content: 'Test' }],
        sectionCount: 7,
        bookType: 'novel',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('exakt 7');
    });

    it('builds English user message for en locale', () => {
      (useCase as any)._currentLocale = 'en';
      (useCase as any)._currentInput = {
        conversationHistory: [
          { role: 'user', content: 'I want to write a story about a dragon.' },
        ],
        sectionCount: 5,
        bookType: 'childrens_book',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('USER: I want to write');
      expect(result).toContain('Language: English');
    });
  });
});
