/**
 * Book Creator UseCases Integration Tests
 *
 * Tests for all 9 Book Creator use cases:
 * - Genre, Character, Setting, Plot, Narrative, Style, Audience, Section, BookTitle
 *
 * Test modes:
 * - Dry mode (default): Tests prompt generation without LLM calls
 * - Live mode: Makes real LLM calls with extended timeouts
 */
import { describe, it, expect, beforeAll } from 'vitest';
import {
  buildLiveTestRequest,
  validateLiveLLMEnvironment,
  logLiveTestStart,
  logLiveTestResult,
} from '../helpers/live-llm-test-helper';

// Extended timeout for LLM calls (30 seconds per test)
const LLM_TIMEOUT = 30000;

// Configure all tests in this file to use extended timeout
// This is needed because all tests make real LLM API calls
import { vi } from 'vitest';
vi.setConfig({ testTimeout: LLM_TIMEOUT });

// ============================================================================
// MOCK DATA - Realistic book context for German children's book
// ============================================================================

const mockScribomateBookData = {
  book: {
    bookType: 'Kinderbuch',
    genre: {
      name: 'Fantasy-Abenteuer',
      description: 'Magische Wesen und epische Quests',
      coreElements: ['Magie', 'Freundschaft', 'Mut'],
    },
    setting: {
      name: 'Zauberwald',
      description: 'Ein mystischer Wald voller magischer Kreaturen',
      location: 'Fantasiewelt',
      timePeriod: 'Zeitlos',
    },
    narrative: {
      name: 'Allwissender Erzähler',
      description: 'Ein freundlicher Erzähler, der alles weiß',
      narrativeTechnique: 'Dritte Person',
      temporalStructure: 'Linear',
    },
    style: {
      name: 'Verspielt-Poetisch',
      description: 'Ein warmer, einladender Schreibstil mit rhythmischen Sätzen',
      proseStyle: 'lyrical',
      tone: ['whimsical', 'hopeful'],
      sentenceStructure: 'varied',
      vocabularyLevel: 'simple',
      dialogueStyle: 'naturalistic',
      descriptionDensity: 'moderate',
    },
    characters: [
      {
        name: 'Flamme',
        description: 'Ein kleiner Drache mit goldenem Schuppenkleid',
        strengths: ['Feueratem', 'Flugfähigkeit'],
        weaknesses: ['Angst vor Wasser'],
      },
    ],
    plot: {
      name: 'Die Suche nach dem Kristall',
      description: 'Flamme muss einen magischen Kristall finden',
      keyMoments: ['Begegnung mit Leo', 'Durchquerung der Höhle', 'Finale Schlacht'],
    },
    sections: [
      { name: 'Die Begegnung', description: 'Flamme trifft Leo zum ersten Mal' },
      { name: 'Das Abenteuer beginnt', description: 'Die Freunde brechen auf' },
      { name: 'Die dunkle Höhle', description: 'Ein gefährlicher Ort' },
    ],
  },
};

// ============================================================================
// TEST SETUP
// ============================================================================

// Helper to get the used prompt from a UseCase execution
async function getUsedPrompt(
  useCase: { execute: (req: any) => Promise<{ usedPrompt: string }> },
  request: any
): Promise<string> {
  const result = await useCase.execute(request);
  return result.usedPrompt;
}

// ============================================================================
// GENRE USECASE TESTS
// ============================================================================

describe('CreateGenreUseCase (Integration)', () => {
  describe('Prompt generation', () => {
    it('generates prompt from user instruction', async () => {
      const { createGenreUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-genre.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle ein Fantasy-Genre für ein Kinderbuch',
        bookLanguage: 'de' as const,
      });

      const result = await createGenreUseCase.execute(request);

      expect(result.usedPrompt).toContain('Fantasy');
      expect(result.usedPrompt).toContain('Kinderbuch');
      expect(result.model).toBeDefined();
    }, LLM_TIMEOUT);

    it('enriches prompt with book context', async () => {
      const { createGenreUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-genre.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle ein passendes Genre',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createGenreUseCase.execute(request);

      // Should include enriched book context
      expect(result.usedPrompt).toContain('Kinderbuch');
    }, LLM_TIMEOUT);
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates genres from LLM', async () => {
      logLiveTestStart('Genre Generation');

      const { createGenreUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-genre.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle ein Fantasy-Genre für ein Kinderbuch über einen kleinen Drachen',
        bookLanguage: 'de' as const,
      });

      const result = await createGenreUseCase.execute(request);

      logLiveTestResult(result);

      expect(result.genres).toBeDefined();
      expect(result.genres.length).toBeGreaterThan(0);
      expect(result.genres[0].name).toBeDefined();
      expect(result.genres[0].description).toBeDefined();

      console.log(`\n🎭 Genre: ${result.genres[0].name}`);
      console.log(`   Description: ${result.genres[0].description.substring(0, 100)}...`);
    });
  });
});

// ============================================================================
// CHARACTER USECASE TESTS
// ============================================================================

describe('CreateCharacterUseCase (Integration)', () => {
  describe('Prompt generation (Dry Mode)', () => {
    it('generates prompt with character requirements', async () => {
      const { createCharacterUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-character.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen mutigen kleinen Drachen als Hauptcharakter',
        bookLanguage: 'de' as const,
      });

      const result = await createCharacterUseCase.execute(request);

      expect(result.usedPrompt).toContain('Drachen');
      expect(result.usedPrompt).toContain('mutig');
    });

    it('enriches prompt with existing book context', async () => {
      const { createCharacterUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-character.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen Freund für den Hauptcharakter',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createCharacterUseCase.execute(request);

      // Should include book context with existing characters
      expect(result.usedPrompt).toContain('Flamme');
    });

    it('injects style context into character generation', async () => {
      const { createCharacterUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-character.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen neuen Charakter',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createCharacterUseCase.execute(request);

      // Style should be injected into character generation prompt
      // This ensures characters are created consistent with the defined style
      expect(result.usedPrompt).toContain('Verspielt-Poetisch');
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates characters from LLM with full book context including style', async () => {
      logLiveTestStart('Character Generation (with Style Context)');

      const { createCharacterUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-character.usecase'
      );

      // Use full book context to verify style injection in Live LLM flow
      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen kleinen Drachen namens Flamme als Hauptcharakter',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createCharacterUseCase.execute(request);

      logLiveTestResult(result);

      expect(result.characters).toBeDefined();
      expect(result.characters.length).toBeGreaterThan(0);
      expect(result.characters[0].name).toBeDefined();
      expect(result.characters[0].description).toBeDefined();

      // Verify style was included in the prompt (important for consistent character creation)
      expect(result.usedPrompt).toContain('Verspielt-Poetisch');

      console.log(`\n👤 Character: ${result.characters[0].name}`);
      console.log(`   Description: ${result.characters[0].description.substring(0, 100)}...`);
    });
  });
});

// ============================================================================
// SETTING USECASE TESTS
// ============================================================================

describe('CreateSettingUseCase (Integration)', () => {
  describe('Prompt generation (Dry Mode)', () => {
    it('generates prompt with setting requirements', async () => {
      const { createSettingUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-setting.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen mystischen Zauberwald als Setting',
        bookLanguage: 'de' as const,
      });

      const result = await createSettingUseCase.execute(request);

      expect(result.usedPrompt).toContain('Zauberwald');
      expect(result.usedPrompt).toContain('mystisch');
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates settings from LLM', async () => {
      logLiveTestStart('Setting Generation');

      const { createSettingUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-setting.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen mystischen Zauberwald für ein Kinderbuch über einen Drachen',
        bookLanguage: 'de' as const,
      });

      const result = await createSettingUseCase.execute(request);

      logLiveTestResult(result);

      expect(result.settings).toBeDefined();
      expect(result.settings.length).toBeGreaterThan(0);
      expect(result.settings[0].name).toBeDefined();
      expect(result.settings[0].description).toBeDefined();

      console.log(`\n🏞️ Setting: ${result.settings[0].name}`);
      console.log(`   Description: ${result.settings[0].description.substring(0, 100)}...`);
    });
  });
});

// ============================================================================
// PLOT USECASE TESTS
// ============================================================================

describe('CreatePlotUseCase (Integration)', () => {
  describe('Prompt generation (Dry Mode)', () => {
    it('generates prompt with plot requirements', async () => {
      const { createPlotUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-plot.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle eine Abenteuer-Handlung für ein Kinderbuch',
        bookLanguage: 'de' as const,
      });

      const result = await createPlotUseCase.execute(request);

      expect(result.usedPrompt).toContain('Abenteuer');
      expect(result.usedPrompt).toContain('Kinderbuch');
    });

    it('enriches prompt with book context', async () => {
      const { createPlotUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-plot.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle eine passende Handlung',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createPlotUseCase.execute(request);

      // Should include book context
      expect(result.usedPrompt).toContain('Zauberwald');
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates plots from LLM', async () => {
      logLiveTestStart('Plot Generation');

      const { createPlotUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-plot.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle eine spannende Abenteuer-Handlung für ein Kinderbuch über einen Drachen im Zauberwald',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createPlotUseCase.execute(request);

      logLiveTestResult(result);

      expect(result.plots).toBeDefined();
      expect(result.plots.length).toBeGreaterThan(0);
      expect(result.plots[0].name).toBeDefined();
      expect(result.plots[0].description).toBeDefined();

      console.log(`\n📖 Plot: ${result.plots[0].name}`);
      console.log(`   Description: ${result.plots[0].description.substring(0, 100)}...`);
    });
  });
});

// ============================================================================
// AUDIENCE USECASE TESTS
// ============================================================================

describe('CreateAudienceUseCase (Integration)', () => {
  describe('Prompt generation (Dry Mode)', () => {
    it('generates prompt with audience requirements', async () => {
      const { createAudienceUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-audience.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle eine Zielgruppe für ein Kinderbuch (6-10 Jahre)',
        bookLanguage: 'de' as const,
      });

      const result = await createAudienceUseCase.execute(request);

      expect(result.usedPrompt).toContain('Kinderbuch');
      expect(result.usedPrompt).toContain('6-10');
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates audiences from LLM', async () => {
      logLiveTestStart('Audience Generation');

      const { createAudienceUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-audience.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle eine Zielgruppe für ein Fantasy-Kinderbuch über einen kleinen Drachen (Alter 6-10)',
        bookLanguage: 'de' as const,
      });

      const result = await createAudienceUseCase.execute(request);

      logLiveTestResult(result);

      expect(result.audiences).toBeDefined();
      expect(result.audiences.length).toBeGreaterThan(0);
      expect(result.audiences[0].name).toBeDefined();
      expect(result.audiences[0].description).toBeDefined();

      console.log(`\n👥 Audience: ${result.audiences[0].name}`);
      console.log(`   Description: ${result.audiences[0].description.substring(0, 100)}...`);
    });
  });
});

// ============================================================================
// NARRATIVE USECASE TESTS
// ============================================================================

describe('CreateNarrativeUseCase (Integration)', () => {
  describe('Prompt generation (Dry Mode)', () => {
    it('generates prompt with narrative requirements', async () => {
      const { createNarrativeUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-narrative.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen Erzählstil in der dritten Person',
        bookLanguage: 'de' as const,
      });

      const result = await createNarrativeUseCase.execute(request);

      expect(result.usedPrompt).toContain('Erzählstil');
      expect(result.usedPrompt).toContain('Person');
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates narratives from LLM', async () => {
      logLiveTestStart('Narrative Generation');

      const { createNarrativeUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-narrative.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen kindgerechten Erzählstil für ein Fantasy-Abenteuer',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createNarrativeUseCase.execute(request);

      logLiveTestResult(result);

      expect(result.narratives).toBeDefined();
      expect(result.narratives.length).toBeGreaterThan(0);
      expect(result.narratives[0].name).toBeDefined();
      expect(result.narratives[0].description).toBeDefined();

      console.log(`\n✍️ Narrative: ${result.narratives[0].name}`);
      console.log(`   Description: ${result.narratives[0].description.substring(0, 100)}...`);
    });
  });
});

// ============================================================================
// STYLE USECASE TESTS
// ============================================================================

describe('CreateStyleUseCase (Integration)', () => {
  describe('Prompt generation (Dry Mode)', () => {
    it('generates prompt with style requirements', async () => {
      const { createStyleUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-style.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen literarischen Schreibstil',
        bookLanguage: 'de' as const,
      });

      const result = await createStyleUseCase.execute(request);

      expect(result.usedPrompt).toContain('literarisch');
      expect(result.usedPrompt).toContain('Schreibstil');
    });

    it('enriches prompt with book context', async () => {
      const { createStyleUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-style.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen passenden Schreibstil',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createStyleUseCase.execute(request);

      // Should include book context (bookType from data)
      expect(result.usedPrompt).toContain('Kinderbuch');
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates styles from LLM', async () => {
      logLiveTestStart('Style Generation');

      const { createStyleUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-style.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen kindgerechten, humorvollen Schreibstil für ein Fantasy-Abenteuer',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createStyleUseCase.execute(request);

      logLiveTestResult(result);

      expect(result.styles).toBeDefined();
      expect(result.styles.length).toBeGreaterThan(0);
      expect(result.styles[0].name).toBeDefined();
      expect(result.styles[0].description).toBeDefined();
      expect(result.styles[0].proseStyle).toBeDefined();
      expect(result.styles[0].tone).toBeDefined();
      expect(Array.isArray(result.styles[0].tone)).toBe(true);

      console.log(`\n🎨 Style: ${result.styles[0].name}`);
      console.log(`   Prose Style: ${result.styles[0].proseStyle}`);
      console.log(`   Tone: ${result.styles[0].tone.join(', ')}`);
      console.log(`   Description: ${result.styles[0].description.substring(0, 100)}...`);
    });
  });
});

// ============================================================================
// SECTION (BOOK STRUCTURE) USECASE TESTS
// ============================================================================

describe('CreateSectionUseCase (Integration)', () => {
  describe('Prompt generation (Dry Mode)', () => {
    it('generates prompt with section requirements', async () => {
      const { createSectionUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-section.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle 5 Kapitel für das Kinderbuch',
        bookLanguage: 'de' as const,
      });

      const result = await createSectionUseCase.execute(request);

      expect(result.usedPrompt).toContain('Kapitel');
      expect(result.usedPrompt).toContain('5');
    });

    it('enriches prompt with book context', async () => {
      const { createSectionUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-section.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle die Kapitelstruktur',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createSectionUseCase.execute(request);

      // Should include book context (genre, plot, etc.)
      expect(result.usedPrompt).toContain('Fantasy');
    });

    it('injects style and narrative context into section generation', async () => {
      const { createSectionUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-section.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle die Kapitelstruktur',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createSectionUseCase.execute(request);

      // Style and narrative should be injected for consistent chapter planning
      expect(result.usedPrompt).toContain('Verspielt-Poetisch');
      expect(result.usedPrompt).toContain('Allwissender Erzähler');
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates sections from LLM', async () => {
      logLiveTestStart('Section (Chapter) Generation');

      const { createSectionUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-section.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle 3 Kapitel für ein Kinderbuch über Flamme den Drachen',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createSectionUseCase.execute(request);

      logLiveTestResult(result);

      expect(result.sections).toBeDefined();
      expect(result.sections.length).toBeGreaterThan(0);
      expect(result.sections[0].name).toBeDefined();
      expect(result.sections[0].description).toBeDefined();

      console.log(`\n📚 Sections generated: ${result.sections.length}`);
      result.sections.forEach((s, i) => {
        console.log(`   ${i + 1}. ${s.name}`);
      });
    });
  });
});

// ============================================================================
// BOOK TITLE USECASE TESTS
// ============================================================================

describe('CreateBookTitleUseCase (Integration)', () => {
  describe('Prompt generation (Dry Mode)', () => {
    it('generates prompt with title requirements', async () => {
      const { createBookTitleUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-book-title.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen Titel für das Kinderbuch über einen Drachen',
        bookLanguage: 'de' as const,
      });

      const result = await createBookTitleUseCase.execute(request);

      expect(result.usedPrompt).toContain('Titel');
      expect(result.usedPrompt).toContain('Drachen');
    });

    it('enriches prompt with full book context', async () => {
      const { createBookTitleUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-book-title.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen passenden Buchtitel',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createBookTitleUseCase.execute(request);

      // Should include book context
      expect(result.usedPrompt).toContain('Flamme');
    });

    it('injects style context into book title generation', async () => {
      const { createBookTitleUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-book-title.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen passenden Buchtitel',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createBookTitleUseCase.execute(request);

      // Style should inform title generation for tonal consistency
      expect(result.usedPrompt).toContain('Verspielt-Poetisch');
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates book titles from LLM', async () => {
      logLiveTestStart('Book Title Generation');

      const { createBookTitleUseCase } = await import(
        '@/usecases/ai-usecases/book-creator/create-book-title.usecase'
      );

      const request = buildLiveTestRequest({
        prompt: 'Erstelle einen magischen Buchtitel',
        scribomateBookData: mockScribomateBookData,
        bookLanguage: 'de' as const,
      });

      const result = await createBookTitleUseCase.execute(request);

      logLiveTestResult(result);

      expect(result.titles).toBeDefined();
      expect(result.titles.length).toBeGreaterThan(0);
      expect(result.titles[0].name).toBeDefined();

      console.log(`\n📕 Book Titles generated: ${result.titles.length}`);
      result.titles.forEach((t, i) => {
        console.log(`   ${i + 1}. "${t.name}"`);
      });
    });
  });
});
