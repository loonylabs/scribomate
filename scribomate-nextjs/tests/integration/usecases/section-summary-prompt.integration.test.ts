/**
 * Integration Test: Section Summary Prompt Generation
 *
 * Tests the complete flow from UseCase → Data Extractor → Prompt Formatter
 * to ensure the generated prompt contains all required data.
 *
 * Run modes:
 * - DRY MODE (default): Only tests prompt generation, no LLM call
 *   `npm run test -- tests/integration`
 *
 * - LIVE MODE: Makes actual LLM call to verify end-to-end
 *   PowerShell: `$env:INTEGRATION_TEST_LLM="true"; npm run test -- tests/integration`
 *   Bash: `INTEGRATION_TEST_LLM=true npm run test -- tests/integration`
 *
 * This test would have caught the bug where sectionText was missing from the prompt.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { extractContextData } from '@/shared/utils/request-parser/data-extractor';
import { formatPrompt } from '@/shared/utils/request-parser/prompt-formatter';
import {
  TEST_MODEL,
  buildLiveTestRequest,
  validateLiveLLMEnvironment,
  logLiveTestStart,
  logLiveTestResult,
} from '../helpers/live-llm-test-helper';

describe('Section Summary Prompt Generation (Integration)', () => {
  // Test data that simulates what the UseCase builds
  const mockSectionText = 'Der kleine Drache Flamme flog über die grünen Berge. Er suchte nach seinem Freund, dem mutigen Ritter Leo. "Wo bist du?", rief Flamme in den Wind. Plötzlich sah er eine Höhle...';

  const mockSections = [
    { name: 'Die Begegnung', description: 'Flamme trifft Leo zum ersten Mal' },
    { name: 'Das Abenteuer beginnt', description: 'Die Freunde brechen auf' },
    { name: 'Die dunkle Höhle', description: 'Ein gefährlicher Ort' },
  ];

  const mockBookSections = [
    {
      id: 'section-0',
      name: 'Die Begegnung',
      rewrite: { content: 'Es war einmal ein kleiner Drache namens Flamme, der in einem gemütlichen Vulkan lebte...' },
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
      // Current section - no content yet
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
    },
  };

  /**
   * Simulates what the UseCase.formatContext() builds
   * This is the critical piece that was broken before the fix
   */
  function buildEnrichedRequest(sectionText: string, currentSectionIndex: number) {
    const sectionData = mockSections[currentSectionIndex] || {};

    const polish = {
      id: `polished_${Date.now()}`,
      title: sectionData.name || 'Section',
      content: sectionText,
      basedOnDraft: 'draft_test',
      polishedAt: new Date().toISOString(),
    };

    // This structure must match what the UseCase builds
    return {
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      // Top-level fields for data-extractor compatibility (THE FIX)
      polish,
      sectionData: {
        sectionNr: currentSectionIndex + 1,
        name: sectionData.name,
        description: sectionData.description,
      },
      // Entity Schema Refactoring: Database-backed data
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      // Legacy structure (also included for compatibility)
      prompt: {
        bookContext: {
          currentPolish: polish,
          sectionData,
        },
      },
    };
  }

  describe('Prompt contains section content (THE BUG FIX)', () => {
    it('includes sectionText in the generated prompt', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);

      // Extract data (this is what data-extractor.ts does)
      const extractedData = extractContextData(enrichedRequest);

      // Format prompt (this is what prompt-formatter.ts does)
      const prompt = formatPrompt(extractedData);

      // THE CRITICAL CHECK: sectionText must be in the prompt!
      expect(prompt).toContain(mockSectionText);
      expect(prompt).toContain('Der kleine Drache Flamme');
      expect(prompt).toContain('Wo bist du?');
    });

    it('includes section name and number in the prompt', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);
      const extractedData = extractContextData(enrichedRequest);
      const prompt = formatPrompt(extractedData);

      expect(prompt).toContain('Das Abenteuer beginnt');
      expect(prompt).toContain('Nr. 2'); // 1-based numbering
    });

    it('includes previous section content for continuity', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);
      const extractedData = extractContextData(enrichedRequest);
      const prompt = formatPrompt(extractedData);

      // Previous section rewrite should be included
      expect(prompt).toContain('Es war einmal ein kleiner Drache namens Flamme');

      // Previous section summary should be included
      expect(prompt).toContain('Flamme und Leo werden Freunde');
    });

    it('includes characters from WorldContext', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);
      const extractedData = extractContextData(enrichedRequest);
      const prompt = formatPrompt(extractedData);

      expect(prompt).toContain('Flamme');
      expect(prompt).toContain('Leo');
      expect(prompt).toContain('goldenen Schuppen');
    });

    it('includes book context (genre, setting)', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);
      const extractedData = extractContextData(enrichedRequest);
      const prompt = formatPrompt(extractedData);

      expect(prompt).toContain('Drachen-Abenteuer');
      expect(prompt).toContain('childrens_book');
    });
  });

  describe('Edge cases', () => {
    it('handles first section (no previous sections)', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 0);
      const extractedData = extractContextData(enrichedRequest);
      const prompt = formatPrompt(extractedData);

      // Should still contain the section text
      expect(prompt).toContain(mockSectionText);

      // Should not crash, previousSections should be undefined or empty
      expect(extractedData.previousSections).toBeUndefined();
    });

    it('handles last section (no next sections)', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 2);
      const extractedData = extractContextData(enrichedRequest);

      expect(extractedData.nextSections).toHaveLength(0);
    });

    it('handles empty sectionText gracefully', () => {
      const enrichedRequest = buildEnrichedRequest('', 1);
      const extractedData = extractContextData(enrichedRequest);
      const prompt = formatPrompt(extractedData);

      // Should still generate a prompt with structure
      expect(prompt).toContain('AKTUELLER KONTEXT');
      expect(prompt).toContain('Das Abenteuer beginnt');
    });

    it('handles missing bookSections gracefully', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);
      delete (enrichedRequest as any).bookSections;

      const extractedData = extractContextData(enrichedRequest);
      const prompt = formatPrompt(extractedData);

      // Should still contain the section text
      expect(prompt).toContain(mockSectionText);

      // Previous section should exist but without fullDraft
      expect(extractedData.previousSections?.[0]?.fullDraft).toBeUndefined();
    });
  });

  describe('Data extraction verification', () => {
    it('extracts currentPolish from top-level polish field', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);
      const extractedData = extractContextData(enrichedRequest);

      expect(extractedData.currentPolish).toBeDefined();
      expect(extractedData.currentPolish?.content).toBe(mockSectionText);
    });

    it('extracts sectionData correctly', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);
      const extractedData = extractContextData(enrichedRequest);

      expect(extractedData.sectionData).toBeDefined();
      expect(extractedData.sectionData.sectionNr).toBe(2);
      expect(extractedData.sectionData.name).toBe('Das Abenteuer beginnt');
    });

    it('extracts previousSections with fullDraft from bookSections', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);
      const extractedData = extractContextData(enrichedRequest);

      expect(extractedData.previousSections).toHaveLength(1);
      expect(extractedData.previousSections?.[0].fullDraft).toContain('Es war einmal');
      expect(extractedData.previousSections?.[0].summary).toBeDefined();
    });

    it('extracts characters into bookContext', () => {
      const enrichedRequest = buildEnrichedRequest(mockSectionText, 1);
      const extractedData = extractContextData(enrichedRequest);

      expect(extractedData.bookContext?.characters).toEqual(mockCharacters);
    });
  });

  // Live LLM test - only runs when INTEGRATION_TEST_LLM=true
  // These tests make actual LLM calls and verify the full pipeline works.
  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('generates a valid summary from the LLM', async () => {
      logLiveTestStart('Section Summary Generation');

      // Import the actual UseCase
      const { createSectionSummaryUseCase } = await import(
        '@/usecases/ai-usecases/book-section-creator/create-section-summary.usecase'
      );

      // Build request with correct model and provider (bypasses DB lookup)
      const request = buildLiveTestRequest({
        sectionText: mockSectionText,
        currentSectionIndex: 1,
        sectionId: 'test-section',
        sectionData: { sectionName: 'Das Abenteuer beginnt' },
        scribomateBookData: mockScribomateBookData,
        sections: mockSections,
        bookSections: mockBookSections,
        characters: mockCharacters,
        bookLanguage: 'de' as const,
        prompt: {},
      });

      console.log(`\n📤 Request model: ${request.model}`);
      console.log(`   Request provider: ${request.provider}`);

      const result = await createSectionSummaryUseCase.execute(request);

      logLiveTestResult(result);
      console.log('\n📝 Generated Prompt (first 500 chars):\n', result.usedPrompt.slice(0, 500));
      console.log('\n📊 Summary Result:\n', JSON.stringify(result.summaries[0], null, 2));

      // Verify the prompt contained the section text
      expect(result.usedPrompt).toContain(mockSectionText);
      expect(result.usedPrompt).toContain('Der kleine Drache Flamme');

      // Verify we got a valid summary back
      expect(result.summaries).toHaveLength(1);
      expect(result.summaries[0]).toBeDefined();

      // The summary should reference characters from our text
      const summary = result.summaries[0];
      expect(summary.characters?.length).toBeGreaterThan(0);

      // Verify the model was used correctly
      expect(result.model).toBe(TEST_MODEL);
    }, 60000); // 60 second timeout for LLM call
  });
});
