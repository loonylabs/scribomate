/**
 * GenerateWhiteboardStorySectionUseCase Unit Tests
 *
 * Tests the section generation use case logic without API calls.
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
import { GenerateWhiteboardStorySectionUseCase } from '@/usecases/ai-usecases/whiteboard/generate-story-section.usecase';
import type {
  WhiteboardStoryConcept,
  GeneratedWhiteboardSection,
} from '@/shared/types/whiteboard-story.types';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

describe('GenerateWhiteboardStorySectionUseCase', () => {
  let useCase: GenerateWhiteboardStorySectionUseCase;

  const mockConcept: WhiteboardStoryConcept = {
    title: 'Der magische Wald',
    genre: {
      name: 'Kinderbuch-Fantasy',
      description: 'Magisches Abenteuer mit sprechenden Tieren',
    },
    plot: {
      premise: 'Ein Mädchen entdeckt einen geheimen Wald hinter ihrem Haus.',
      keyMoments: ['Emma findet die Pforte', 'Felix erscheint', 'Der Wald wird gerettet'],
    },
    sections: [
      { index: 0, title: 'Die Entdeckung', outline: 'Emma findet die versteckte Pforte.' },
      { index: 1, title: 'Neue Freunde', outline: 'Sie trifft den weisen Fuchs.' },
      { index: 2, title: 'Das Abenteuer', outline: 'Gemeinsam retten sie den Wald.' },
      { index: 3, title: 'Der Sieg', outline: 'Mit Mut und Freundschaft gelingt es.' },
    ],
    setting: {
      name: 'Der verzauberte Wald',
      description: 'Ein magischer Wald voller leuchtender Pilze',
      atmosphere: 'Geheimnisvoll aber freundlich',
    },
    narrativeStyle: {
      tone: 'Abenteuerlich und herzerwärmend',
      perspective: 'Personaler Erzähler',
      narrativeTechnique: 'Linear chronologisch',
      temporalStructure: 'Chronologisch',
      tense: 'Präteritum',
      linguisticStyle: 'kindgerecht',
      sentenceComplexity: 'kurze Sätze',
    },
    writingGuidance: {
      descriptionDensity: 'sparsam',
      avoidances: 'keine Klischees',
    },
    mainCharacter: {
      name: 'Emma',
      description: 'Ein neugieriges 10-jähriges Mädchen',
      traits: ['neugierig', 'mutig', 'freundlich'],
      speakingStyle: 'kindlich-fragend',
    },
    supportingCharacters: [
      {
        name: 'Felix der Fuchs',
        role: 'Weiser Ratgeber',
        description: 'Ein alter Fuchs',
        traits: ['weise'],
        speakingStyle: 'ruhig',
      },
    ],
  };

  const mockCharacters: CharacterDetail[] = [
    {
      name: 'Emma',
      description: 'Ein neugieriges 10-jähriges Mädchen',
      traits: ['neugierig', 'mutig', 'freundlich'],
      speakingStyle: 'kindlich-fragend',
      isProtagonist: true,
      role: 'Protagonistin',
    },
    {
      name: 'Felix der Fuchs',
      role: 'Weiser Ratgeber',
      description: 'Ein alter Fuchs',
      traits: ['weise'],
      speakingStyle: 'ruhig',
      isProtagonist: false,
    },
  ];

  const mockPreviousSections: GeneratedWhiteboardSection[] = [
    {
      index: 0,
      title: 'Die Entdeckung',
      content: 'Emma stand im Garten und bemerkte etwas Seltsames...',
      wordCount: 450,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new GenerateWhiteboardStorySectionUseCase();
  });

  describe('createResult', () => {
    it('parses JSON response correctly (primary path)', () => {
      const innerContent = 'Emma betrat den Wald und sah leuchtende Pilze. Der Fuchs saß auf einem Stein und lächelte sie an.';
      const jsonResponse = JSON.stringify({ content: innerContent });

      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: [],
        sectionIndex: 1,
        previousSections: mockPreviousSections,
        bookType: 'childrens_book',
      };

      const result = (useCase as any).createResult(jsonResponse, 'test-prompt');

      expect(result.section).toBeDefined();
      expect(result.section.index).toBe(1);
      expect(result.section.title).toBe('Neue Freunde');
      expect(result.section.content).toBe(innerContent);
      expect(result.section.wordCount).toBe(18); // "Emma betrat den Wald und sah leuchtende Pilze. Der Fuchs saß auf einem Stein und lächelte sie an."
    });

    it('parses plain text response correctly (fallback path)', () => {
      const sectionContent =
        'Emma betrat den Wald und sah leuchtende Pilze. Der Fuchs saß auf einem Stein und lächelte sie an. "Willkommen", sagte er.';

      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: [],
        sectionIndex: 1,
        previousSections: mockPreviousSections,
        bookType: 'childrens_book',
      };

      const result = (useCase as any).createResult(sectionContent, 'test-prompt');

      expect(result.section).toBeDefined();
      expect(result.section.index).toBe(1);
      expect(result.section.title).toBe('Neue Freunde');
      expect(result.section.content).toBe(sectionContent);
      expect(result.section.wordCount).toBeGreaterThan(0);
    });

    it('handles response wrapped in markdown code blocks', () => {
      const sectionContent = 'Emma betrat den Wald und sah leuchtende Pilze.';
      const wrappedResponse = '```\n' + sectionContent + '\n```';

      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: [],
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
      };

      const result = (useCase as any).createResult(wrappedResponse, 'test-prompt');

      expect(result.section.content).toBe(sectionContent);
    });

    it('calculates word count correctly', () => {
      // A sentence with exactly 10 words
      const sectionContent = 'One two three four five six seven eight nine ten.';

      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: [],
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
      };

      const result = (useCase as any).createResult(sectionContent, 'test-prompt');

      expect(result.section.wordCount).toBe(10);
    });

    it('uses section title from concept', () => {
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: [],
        sectionIndex: 2,
        previousSections: mockPreviousSections,
        bookType: 'childrens_book',
      };

      const result = (useCase as any).createResult('Content here', 'test-prompt');

      expect(result.section.title).toBe('Das Abenteuer');
    });

    it('uses fallback title when section not found', () => {
      (useCase as any)._currentInput = {
        concept: { ...mockConcept, sections: [] },
        characters: [],
        sectionIndex: 5,
        previousSections: [],
        bookType: 'childrens_book',
      };

      const result = (useCase as any).createResult('Content here', 'test-prompt');

      expect(result.section.title).toBe('Section 6');
    });

    it('preserves model and prompt info in result', () => {
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: [],
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
      };

      const result = (useCase as any).createResult('Content here', 'test-prompt-used');

      expect(result.usedPrompt).toBe('test-prompt-used');
      expect(result.generatedContent).toBe('Content here');
    });
  });

  describe('getSystemMessage', () => {
    it('returns German system message by default', () => {
      (useCase as any)._currentLocale = 'de';
      const systemMessage = (useCase as any).getSystemMessage();

      expect(systemMessage).toContain('erfahrener Autor');
      expect(systemMessage).toContain('nächste Kapitel');
    });

    it('returns English system message for en locale', () => {
      (useCase as any)._currentLocale = 'en';
      const systemMessage = (useCase as any).getSystemMessage();

      expect(systemMessage).toContain('experienced author');
      expect(systemMessage).toContain('next chapter');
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
        prompt: { bookType: 'childrens_book', targetAgeGroup: '9-11' },
      });

      expect(systemMessage).toContain('MITTELSTUFE');
      expect(systemMessage).toContain('9-11');
    });

    it('includes dialogue formatting block in system message', () => {
      (useCase as any)._currentLocale = 'de';
      const systemMessage = (useCase as any).getSystemMessage();

      expect(systemMessage).toContain('FORMATIERUNG VON DIALOGEN');
      expect(systemMessage).toContain('doppelten Anführungszeichen');
    });

    it('includes dialog density variation in system message when set', () => {
      (useCase as any)._currentLocale = 'de';
      const systemMessage = (useCase as any).getSystemMessage({
        prompt: { dialogDensity: 75 },
      });

      expect(systemMessage).toContain('75%');
      expect(systemMessage).toContain('Dialoganteil');
      expect(systemMessage).toContain('dialog-dominiert');
    });

    it('includes novel guidance when book type is novel', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentBookType = 'novel';

      const systemMessage = (useCase as any).getSystemMessage({
        prompt: { bookType: 'novel' },
      });

      expect(systemMessage).toContain('Roman');
    });
  });

  describe('getUserTemplate', () => {
    it('builds user message with concept and section info', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: mockCharacters,
        sectionIndex: 1,
        previousSections: mockPreviousSections,
        bookType: 'childrens_book',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('Der magische Wald');
      expect(result).toContain('Emma');
      expect(result).toContain('Neue Freunde');
      expect(result).toContain('Sie trifft den weisen Fuchs');
      expect(result).toContain('2 von 4');
    });

    it('includes previous section summary when available', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: mockCharacters,
        sectionIndex: 1,
        previousSections: mockPreviousSections,
        bookType: 'childrens_book',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('Die Entdeckung');
      expect(result).toContain('Emma stand im Garten');
    });

    it('indicates first chapter when no previous sections', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: mockCharacters,
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('erste Kapitel');
    });

    it('includes correct word count target for default density', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: mockCharacters,
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      // Default density 'standard' = 500 words
      expect(result).toContain('500');
    });

    it('includes word count target for detailed density', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: mockCharacters,
        sectionIndex: 0,
        previousSections: [],
        bookType: 'novel',
        sectionDensity: 'detailed',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      // Detailed density = 700 words
      expect(result).toContain('700');
    });

    it('includes word count target 150 for nano density', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: mockCharacters,
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
        sectionDensity: 'nano',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('150');
    });

    it('injects dialog density line into user message when set', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: mockCharacters,
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
        dialogDensity: 70,
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('70%');
      expect(result).toContain('Dialogdichte');
    });

    it('omits dialog density line when not set', () => {
      (useCase as any)._currentLocale = 'de';
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: mockCharacters,
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).not.toContain('Dialogdichte');
    });

    it('builds English user message for en locale', () => {
      (useCase as any)._currentLocale = 'en';
      (useCase as any)._currentInput = {
        concept: mockConcept,
        characters: mockCharacters,
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
      };

      const template = (useCase as any).getUserTemplate();
      const result = template('');

      expect(result).toContain('Story Concept');
      expect(result).toContain('Current Chapter');
      expect(result).toContain('Language: English');
    });
  });
});
