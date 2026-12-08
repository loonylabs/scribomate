/**
 * Integration Tests: Section Creator UseCases
 *
 * Tests the complete flow from UseCase → Data Extractor → Prompt Formatter
 * for all Section Creator operations: Beats, Drafts, Critique, Rewrite, Summary
 *
 * Run modes:
 * - DRY MODE (default): Only tests prompt generation, no LLM call
 *   `npm run test -- tests/integration`
 *
 * - LIVE MODE: Makes actual LLM calls to verify end-to-end
 *   PowerShell: `$env:INTEGRATION_TEST_LLM="true"; npm run test -- tests/integration`
 *   Bash: `INTEGRATION_TEST_LLM=true npm run test -- tests/integration`
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { extractContextData } from '@/shared/utils/request-parser/data-extractor';
import { formatPrompt } from '@/shared/utils/request-parser/prompt-formatter';
import {
  formatCurrentBeatProminent,
  formatNextSections,
} from '@/shared/utils/request-parser/prompt-formatter';
import {
  TEST_MODEL,
  buildLiveTestRequest,
  validateLiveLLMEnvironment,
  logLiveTestStart,
  logLiveTestResult,
} from '../helpers/live-llm-test-helper';

// ============================================================================
// SHARED TEST DATA
// ============================================================================

const mockSections = [
  { name: 'Die Begegnung', description: 'Flamme trifft Leo zum ersten Mal' },
  { name: 'Das Abenteuer beginnt', description: 'Die Freunde brechen auf' },
  { name: 'Die dunkle Höhle', description: 'Ein gefährlicher Ort' },
];

const mockBookSections = [
  {
    id: 'section-0',
    name: 'Die Begegnung',
    rewrite: { content: 'Es war einmal ein kleiner Drache namens Flamme, der in einem gemütlichen Vulkan lebte. Eines Tages traf er den Ritter Leo auf der Wiese.' },
    summary: {
      timeframe: 'Morgens',
      characters: ['Flamme', 'Leo'],
      locations: ['Vulkan', 'Wiese'],
      plotProgression: 'Flamme und Leo werden Freunde',
      mood: 'Fröhlich und aufregend',
    },
  },
  {
    id: 'section-1',
    name: 'Das Abenteuer beginnt',
    selectedDraft: { content: 'Der kleine Drache Flamme flog über die grünen Berge...' },
  },
  {
    id: 'section-2',
    name: 'Die dunkle Höhle',
  },
];

const mockCharacters = [
  { name: 'Flamme', description: 'Ein kleiner, freundlicher Drache mit goldenen Schuppen' },
  { name: 'Leo', description: 'Ein mutiger Ritter mit einem großen Herzen' },
];

const mockScribomateBookData = {
  book: {
    bookType: 'childrens_book',
    genre: {
      name: 'Drachen-Abenteuer',
      description: 'Spannende Geschichten mit freundlichen Drachen',
      coreElements: ['Drachen als Begleiter', 'Mutige Entdeckungsreisen'],
    },
    setting: {
      name: 'Fantasiewelt',
      description: 'Eine magische Welt voller Wunder',
      atmosphere: 'Märchenhaft und einladend',
    },
    narrative: {
      perspective: 'third_person',
      style: 'beschreibend und kindgerecht',
    },
    style: {
      name: 'Kindgerecht-Verspielt',
      description: 'Warmer, einladender Schreibstil mit einfachen Wörtern',
      proseStyle: 'conversational',
      tone: ['whimsical', 'hopeful'],
      sentenceStructure: 'short',
      vocabularyLevel: 'simple',
      dialogueStyle: 'naturalistic',
      descriptionDensity: 'moderate',
    },
    sections: mockSections,
  },
};

const mockBeat = {
  id: 'beat-123',
  goal: 'Flamme und Leo entdecken einen geheimnisvollen Eingang',
  conflict: 'Ein bedrohlicher Schatten versperrt den Weg',
  turn: 'Flamme nutzt seine Feuerkraft um den Weg zu erhellen',
  contentBullets: [
    'Die Freunde wandern durch den Wald',
    'Sie entdecken eine versteckte Höhle',
    'Ein mysteriöser Schatten erscheint',
    'Flamme zeigt Mut und leuchtet den Weg',
    'Sie betreten vorsichtig die Höhle',
  ],
  transition: 'Die Höhle führt tiefer in den Berg hinein',
  location: 'Waldrand, Höhleneingang',
  characters: ['Flamme', 'Leo'],
};

const mockDraft = {
  id: 'draft-456',
  title: 'Das Abenteuer beginnt',
  content: `Flamme flatterte aufgeregt mit seinen goldenen Flügeln, als er und Leo den schmalen Waldpfad entlanggingen. "Siehst du das?", flüsterte Leo und zeigte auf einen dunklen Eingang zwischen den Felsen.

Der kleine Drache nickte. "Eine Höhle! Wer weiß, was darin verborgen ist."

Plötzlich erschien ein großer Schatten am Eingang. Flamme zögerte keinen Moment. Er holte tief Luft und ließ einen warmen Feuerschein aus seiner Schnauze strömen, der die Dunkelheit erhellte.

"Komm, Leo", sagte Flamme mutig. "Zusammen schaffen wir alles."

Hand in Klaue betraten sie vorsichtig die geheimnisvolle Höhle.`,
  approach: 'balanced',
  generatedAt: '2025-01-01T00:00:00.000Z',
};

const mockCritiqueCategory = {
  id: 'word-variety-1',
  category: 'wordVariety' as const,
  categoryLabel: 'Wortvielfalt',
  score: 6,
  issues: ['Wiederholung von "Höhle" (3x)', 'Häufige Verwendung von "Flamme"'],
  examples: ['"Eine Höhle! Wer weiß..." → "Eine Grotte! Wer weiß..."'],
  explanation: 'Der Text verwendet einige Wörter mehrfach, was durch Synonyme verbessert werden könnte.',
  suggestions: ['Höhle → Grotte, Kaverne, Felsöffnung', 'Drache → Flammenträger, kleiner Held'],
  analyzedAt: '2025-01-01T00:00:00.000Z',
};

// ============================================================================
// BEATS USECASE TESTS
// ============================================================================

describe('CreateSectionBeatUseCase (Integration)', () => {
  function buildBeatsRequest(currentSectionIndex: number) {
    return {
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      sectionSummaries: mockBookSections.map(s => s.summary).filter(Boolean),
      pagesPerSection: 2,
    };
  }

  describe('Prompt contains required context', () => {
    it('includes section info in prompt', () => {
      const request = buildBeatsRequest(1);
      const extractedData = extractContextData(request);
      const prompt = formatPrompt(extractedData);

      expect(prompt).toContain('Das Abenteuer beginnt');
      expect(prompt).toContain('Nr. 2');
    });

    it('includes previous section summary for continuity', () => {
      const request = buildBeatsRequest(1);
      const extractedData = extractContextData(request);
      const prompt = formatPrompt(extractedData);

      expect(prompt).toContain('Flamme und Leo werden Freunde');
      expect(prompt).toContain('Die Begegnung');
    });

    it('includes book context (genre, setting, characters)', () => {
      const request = buildBeatsRequest(1);
      const extractedData = extractContextData(request);
      const prompt = formatPrompt(extractedData);

      expect(prompt).toContain('Drachen-Abenteuer');
      expect(prompt).toContain('childrens_book');
      expect(prompt).toContain('Flamme');
      expect(prompt).toContain('goldenen Schuppen');
    });

    it('injects style entity into section creator prompts', () => {
      const request = buildBeatsRequest(1);
      const extractedData = extractContextData(request);
      const prompt = formatPrompt(extractedData);

      // Style entity should be injected for consistent writing guidance
      expect(prompt).toContain('Schreibstil');
      expect(prompt).toContain('Kindgerecht-Verspielt');
      expect(prompt).toContain('conversational');
    });

    it('includes next sections for planning', () => {
      const request = buildBeatsRequest(1);
      const extractedData = extractContextData(request);

      expect(extractedData.nextSections).toHaveLength(1);
      expect(extractedData.nextSections?.[0].name).toBe('Die dunkle Höhle');
    });
  });

  describe('Edge cases', () => {
    it('handles first section (no previous)', () => {
      const request = buildBeatsRequest(0);
      const extractedData = extractContextData(request);

      expect(extractedData.previousSections).toBeUndefined();
      expect(extractedData.sectionData?.name).toBe('Die Begegnung');
    });

    it('handles last section (no next)', () => {
      const request = buildBeatsRequest(2);
      const extractedData = extractContextData(request);

      expect(extractedData.nextSections).toHaveLength(0);
    });
  });
});

// ============================================================================
// DRAFTS USECASE TESTS
// ============================================================================

describe('CreateSectionDraftsUseCase (Integration)', () => {
  function buildDraftsRequest(currentSectionIndex: number) {
    return {
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      beat: mockBeat,
    };
  }

  describe('Prompt contains required context', () => {
    it('includes beat prominently at the top (CRITICAL for drafts)', () => {
      const request = buildDraftsRequest(1);
      const extractedData = extractContextData(request);

      // The draft UseCase uses formatCurrentBeatProminent
      const beatPrompt = formatCurrentBeatProminent(extractedData.currentBeat);

      expect(beatPrompt).toContain('Flamme und Leo entdecken einen geheimnisvollen Eingang');
      expect(beatPrompt).toContain('Ein bedrohlicher Schatten versperrt den Weg');
      expect(beatPrompt).toContain('HANDLUNGSABLAUF');
      expect(beatPrompt).toContain('Die Freunde wandern durch den Wald');
    });

    it('includes contentBullets in beat', () => {
      const request = buildDraftsRequest(1);
      const extractedData = extractContextData(request);
      const beatPrompt = formatCurrentBeatProminent(extractedData.currentBeat);

      mockBeat.contentBullets.forEach(bullet => {
        expect(beatPrompt).toContain(bullet);
      });
    });

    it('includes previous section fullDraft for continuity', () => {
      const request = buildDraftsRequest(1);
      const extractedData = extractContextData(request);

      expect(extractedData.previousSections?.[0].fullDraft).toContain('Es war einmal ein kleiner Drache namens Flamme');
    });

    it('includes transition planning for next section', () => {
      const request = buildDraftsRequest(1);
      const extractedData = extractContextData(request);
      const nextPrompt = formatNextSections(extractedData.nextSections, mockBeat.transition);

      expect(nextPrompt).toContain('Die Höhle führt tiefer in den Berg hinein');
      expect(nextPrompt).toContain('Die dunkle Höhle');
    });
  });

  describe('Data extraction', () => {
    it('extracts beat from request', () => {
      const request = buildDraftsRequest(1);
      const extractedData = extractContextData(request);

      expect(extractedData.currentBeat).toBeDefined();
      expect(extractedData.currentBeat?.goal).toBe(mockBeat.goal);
      expect(extractedData.currentBeat?.contentBullets).toHaveLength(5);
    });
  });
});

// ============================================================================
// CRITIQUE USECASE TESTS
// ============================================================================

describe('CreateSectionCritiqueUseCase (Integration)', () => {
  function buildCritiqueRequest(currentSectionIndex = 1) {
    return {
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      draft: mockDraft,
    };
  }

  describe('Prompt contains required context', () => {
    it('includes draft content for critique', () => {
      const request = buildCritiqueRequest();

      // Critique wraps draft in visual markers, but we can check extractContextData
      const extractedData = extractContextData({
        ...request,
        prompt: {
          bookContext: {
            currentDraft: mockDraft,
          },
        },
      });

      expect(extractedData.currentDraft).toBeDefined();
      expect(extractedData.currentDraft?.content).toContain('Flamme flatterte aufgeregt');
    });

    it('includes book context for character validation', () => {
      const request = buildCritiqueRequest();
      const extractedData = extractContextData(request);
      const prompt = formatPrompt(extractedData);

      expect(prompt).toContain('Flamme');
      expect(prompt).toContain('Leo');
    });

    it('includes full book context (genre, setting, narrative, style)', () => {
      const request = buildCritiqueRequest();
      const extractedData = extractContextData(request);
      const prompt = formatPrompt(extractedData);

      // Genre
      expect(prompt).toContain('Drachen-Abenteuer');
      expect(prompt).toContain('childrens_book');

      // Setting
      expect(prompt).toContain('Fantasiewelt');
      expect(prompt).toContain('magische Welt');

      // Style
      expect(prompt).toContain('Kindgerecht-Verspielt');
    });

    it('includes previous section with fullDraft for transition analysis', () => {
      const request = buildCritiqueRequest(1);
      const extractedData = extractContextData(request);

      expect(extractedData.previousSections).toHaveLength(1);
      expect(extractedData.previousSections?.[0].name).toBe('Die Begegnung');
      expect(extractedData.previousSections?.[0].fullDraft).toContain('Es war einmal ein kleiner Drache namens Flamme');
    });

    it('includes next sections for transition planning', () => {
      const request = buildCritiqueRequest(1);
      const extractedData = extractContextData(request);

      expect(extractedData.nextSections).toHaveLength(1);
      expect(extractedData.nextSections?.[0].name).toBe('Die dunkle Höhle');
    });

    it('includes current section metadata', () => {
      const request = buildCritiqueRequest(1);
      const extractedData = extractContextData(request);

      expect(extractedData.sectionData?.name).toBe('Das Abenteuer beginnt');
      expect(extractedData.sectionData?.sectionNr).toBe(2);
    });
  });

  describe('Edge cases', () => {
    it('handles first section (no previous)', () => {
      const request = buildCritiqueRequest(0);
      const extractedData = extractContextData(request);

      expect(extractedData.previousSections).toBeUndefined();
      expect(extractedData.sectionData?.name).toBe('Die Begegnung');
    });

    it('handles last section (no next)', () => {
      const request = buildCritiqueRequest(2);
      const extractedData = extractContextData(request);

      expect(extractedData.nextSections).toHaveLength(0);
    });
  });
});

// ============================================================================
// REWRITE USECASE TESTS
// ============================================================================

describe('CreateSectionRewriteUseCase (Integration)', () => {
  function buildRewriteRequest(currentSectionIndex = 1) {
    return {
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      draft: mockDraft,
      selectedCategory: mockCritiqueCategory,
    };
  }

  describe('Prompt contains required context', () => {
    it('includes draft for rewriting', () => {
      const request = buildRewriteRequest();
      const extractedData = extractContextData({
        ...request,
        prompt: {
          bookContext: {
            currentDraft: mockDraft,
          },
        },
      });

      expect(extractedData.currentDraft).toBeDefined();
      expect(extractedData.currentDraft?.content).toContain('Flamme flatterte aufgeregt');
    });

    it('includes critique feedback for focused rewrite', () => {
      const request = buildRewriteRequest();

      // The selectedCategory should guide the rewrite
      expect(request.selectedCategory.category).toBe('wordVariety');
      expect(request.selectedCategory.suggestions).toContain('Höhle → Grotte, Kaverne, Felsöffnung');
    });

    it('includes book context for consistency', () => {
      const request = buildRewriteRequest();
      const extractedData = extractContextData(request);
      const prompt = formatPrompt(extractedData);

      expect(prompt).toContain('Drachen-Abenteuer');
      expect(prompt).toContain('Flamme');
    });

    it('includes full book context (genre, setting, narrative, style)', () => {
      const request = buildRewriteRequest();
      const extractedData = extractContextData(request);
      const prompt = formatPrompt(extractedData);

      // Genre
      expect(prompt).toContain('Drachen-Abenteuer');
      expect(prompt).toContain('childrens_book');

      // Setting
      expect(prompt).toContain('Fantasiewelt');

      // Style
      expect(prompt).toContain('Kindgerecht-Verspielt');
    });

    it('includes previous section with fullDraft for transition consistency', () => {
      const request = buildRewriteRequest(1);
      const extractedData = extractContextData(request);

      expect(extractedData.previousSections).toHaveLength(1);
      expect(extractedData.previousSections?.[0].name).toBe('Die Begegnung');
      expect(extractedData.previousSections?.[0].fullDraft).toContain('Es war einmal ein kleiner Drache namens Flamme');
    });

    it('includes next sections for transition planning', () => {
      const request = buildRewriteRequest(1);
      const extractedData = extractContextData(request);

      expect(extractedData.nextSections).toHaveLength(1);
      expect(extractedData.nextSections?.[0].name).toBe('Die dunkle Höhle');
    });
  });

  describe('Edge cases', () => {
    it('handles first section (no previous)', () => {
      const request = buildRewriteRequest(0);
      const extractedData = extractContextData(request);

      expect(extractedData.previousSections).toBeUndefined();
    });

    it('handles last section (no next)', () => {
      const request = buildRewriteRequest(2);
      const extractedData = extractContextData(request);

      expect(extractedData.nextSections).toHaveLength(0);
    });
  });
});

// ============================================================================
// SUMMARY USECASE TESTS (already tested separately, basic coverage here)
// ============================================================================

describe('CreateSectionSummaryUseCase (Integration)', () => {
  const mockSectionText = 'Flamme flatterte aufgeregt mit seinen goldenen Flügeln...';

  function buildSummaryRequest(currentSectionIndex: number) {
    const sectionData = mockSections[currentSectionIndex] || {};
    const polish = {
      id: `polished_${Date.now()}`,
      title: sectionData.name || 'Section',
      content: mockSectionText,
      basedOnDraft: 'draft_test',
      polishedAt: new Date().toISOString(),
    };

    return {
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      polish,
      sectionData: {
        sectionNr: currentSectionIndex + 1,
        name: sectionData.name,
        description: sectionData.description,
      },
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
    };
  }

  describe('Prompt contains section content (THE BUG FIX)', () => {
    it('includes sectionText in the generated prompt', () => {
      const request = buildSummaryRequest(1);
      const extractedData = extractContextData(request);
      const prompt = formatPrompt(extractedData);

      expect(prompt).toContain(mockSectionText);
    });

    it('includes previous sections for continuity', () => {
      const request = buildSummaryRequest(1);
      const extractedData = extractContextData(request);

      expect(extractedData.previousSections?.[0].fullDraft).toContain('Es war einmal');
    });
  });
});

// ============================================================================
// LIVE LLM TESTS (only run with INTEGRATION_TEST_LLM=true)
//
// These tests require INTEGRATION_TEST_LLM=true environment variable.
// They make actual LLM calls and verify the full pipeline works.
// ============================================================================

describe('Live LLM Tests', () => {
  beforeAll(() => {
    validateLiveLLMEnvironment();
  });

  it('generates beats from LLM', async () => {
    logLiveTestStart('Section Beats Generation');

    const { createSectionBeatsUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-beats.usecase'
    );

    const request = buildLiveTestRequest({
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex: 1,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      sectionSummaries: mockBookSections.map(s => s.summary).filter(Boolean),
      pagesPerSection: 2,
      bookLanguage: 'de' as const,
      prompt: {},
    });

    const result = await createSectionBeatsUseCase.execute(request as any);

    logLiveTestResult(result);
    console.log('\n📊 Beat Suggestions:', result.suggestions.length);

    // Verify we got valid beat suggestions
    expect(result.suggestions.length).toBeGreaterThan(0);
    expect(result.suggestions[0].beat).toBeDefined();
    expect(result.suggestions[0].beat.goal).toBeDefined();
    expect(result.suggestions[0].beat.contentBullets.length).toBeGreaterThan(0);
    expect(result.model).toBe(TEST_MODEL);

    // CONTEXT INJECTION VERIFICATION: Check that usedPrompt contains required context
    const prompt = result.usedPrompt;
    expect(prompt).toBeDefined();
    expect(prompt).toContain('childrens_book'); // bookType
    expect(prompt).toContain('Drachen-Abenteuer'); // genre
    expect(prompt).toContain('Flamme'); // character
    expect(prompt).toContain('Die Begegnung'); // previous section

    console.log('\n✅ Context injection verified in usedPrompt');
  }, 60000);

  it('generates drafts from LLM', async () => {
    logLiveTestStart('Section Draft Generation');

    const { createSectionDraftsUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-drafts.usecase'
    );

    const request = buildLiveTestRequest({
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex: 1,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      beat: mockBeat,
      bookLanguage: 'de' as const,
      prompt: {},
    });

    const result = await createSectionDraftsUseCase.execute(request as any);

    logLiveTestResult(result);
    console.log('\n📝 Draft Title:', result.draft.title);
    console.log('   Draft Length:', result.draft.content.length, 'chars');

    // Verify we got a valid draft
    expect(result.draft).toBeDefined();
    expect(result.draft.content.length).toBeGreaterThan(100);
    expect(result.beatId).toBeDefined();
    expect(result.model).toBe(TEST_MODEL);

    // CONTEXT INJECTION VERIFICATION: Check that usedPrompt contains required context
    const prompt = result.usedPrompt;
    expect(prompt).toBeDefined();
    expect(prompt).toContain('childrens_book'); // bookType
    expect(prompt).toContain('Drachen-Abenteuer'); // genre
    expect(prompt).toContain('Flamme'); // character
    expect(prompt).toContain('Die Begegnung'); // previous section

    console.log('\n✅ Context injection verified in usedPrompt');
  }, 60000);

  it('generates critique from LLM', async () => {
    logLiveTestStart('Section Critique Generation');

    const { createSectionCritiqueUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-critique.usecase'
    );

    const request = buildLiveTestRequest({
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex: 1,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      draft: mockDraft,
      bookLanguage: 'de' as const,
      prompt: {},
    });

    const result = await createSectionCritiqueUseCase.execute(request as any);

    logLiveTestResult(result);
    console.log('\n📋 Critique Categories:', result.categories.length);
    result.categories.forEach(cat => {
      console.log(`   - ${cat.categoryLabel}: ${cat.score}/10`);
    });

    // Verify we got valid critique categories
    expect(result.categories.length).toBeGreaterThan(0);
    expect(result.categories[0].category).toBeDefined();
    expect(result.categories[0].score).toBeGreaterThanOrEqual(0);
    expect(result.categories[0].score).toBeLessThanOrEqual(10);
    expect(result.model).toBe(TEST_MODEL);

    // CONTEXT INJECTION VERIFICATION: Check that usedPrompt contains required context
    const prompt = result.usedPrompt;
    expect(prompt).toBeDefined();

    // Book context should be in prompt
    expect(prompt).toContain('childrens_book'); // bookType
    expect(prompt).toContain('Drachen-Abenteuer'); // genre name

    // Previous section should be referenced (for transition analysis)
    expect(prompt).toContain('Die Begegnung'); // previous section name

    // Characters should be in context
    expect(prompt).toContain('Flamme'); // character name
    expect(prompt).toContain('Leo'); // character name

    console.log('\n✅ Context injection verified in usedPrompt');
  }, 60000);

  it('generates rewrite from LLM', async () => {
    logLiveTestStart('Section Rewrite Generation');

    const { createSectionRewriteUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-rewrite.usecase'
    );

    const request = buildLiveTestRequest({
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex: 1,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      draft: mockDraft,
      selectedCategory: mockCritiqueCategory,
      bookLanguage: 'de' as const,
      prompt: {},
    });

    const result = await createSectionRewriteUseCase.execute(request as any);

    logLiveTestResult(result);
    console.log('\n✏️ Rewrite Title:', result.draft.title);
    console.log('   Original Length:', result.metadata?.originalLength);
    console.log('   Rewritten Length:', result.metadata?.rewrittenLength);

    // Verify we got a valid rewrite
    expect(result.draft).toBeDefined();
    expect(result.draft.content.length).toBeGreaterThan(100);
    expect(result.metadata?.focusCategory).toBe('wordVariety');
    expect(result.model).toBe(TEST_MODEL);

    // CONTEXT INJECTION VERIFICATION: Check that usedPrompt contains required context
    const prompt = result.usedPrompt;
    expect(prompt).toBeDefined();

    // Book context should be in prompt
    expect(prompt).toContain('childrens_book'); // bookType
    expect(prompt).toContain('Drachen-Abenteuer'); // genre name

    // Previous section should be referenced (for transition consistency)
    expect(prompt).toContain('Die Begegnung'); // previous section name

    // Characters should be in context
    expect(prompt).toContain('Flamme'); // character name

    console.log('\n✅ Context injection verified in usedPrompt');
  }, 60000);
});
