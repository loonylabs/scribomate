/**
 * Utility UseCases Integration Tests
 *
 * Tests for:
 * - CompressEntityUseCase (data compression)
 * - CreateSynonymSuggestionUseCase (synonym suggestions)
 *
 * All tests make real LLM calls with extended timeouts.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import {
  buildLiveTestRequest,
  validateLiveLLMEnvironment,
  logLiveTestStart,
  logLiveTestResult,
} from '../helpers/live-llm-test-helper';

// Extended timeout for LLM calls (30 seconds per test)
vi.setConfig({ testTimeout: 30000 });

// ============================================================================
// COMPRESS ENTITY USECASE TESTS
// ============================================================================

describe('CompressEntityUseCase (Integration)', () => {
  const sampleCharacter = {
    name: 'Flamme',
    description: 'Ein kleiner goldener Drache, der in einem Vulkan am Rande eines magischen Zauberwaldes lebt. Er ist freundlich, neugierig und hat eine besondere Fähigkeit: sein Feuer wärmt, verbrennt aber nicht.',
    appearance: 'Goldene Schuppen, die in der Sonne glitzern, smaragdgrüne Augen voller Weisheit, kleine aber kräftige Flügel',
    strengths: ['Feueratem', 'Flugfähigkeit', 'Freundlichkeit', 'Mut'],
    weaknesses: ['Angst vor tiefem Wasser', 'Manchmal zu neugierig'],
    specialty: 'Kann Freunde in Gefahr spüren',
  };

  describe('Prompt generation', () => {
    it('compresses character data at normal level', async () => {
      const { CompressEntityUseCase } = await import(
        '@/usecases/ai-usecases/compression/compress-entity.usecase'
      );

      const useCase = new CompressEntityUseCase();

      const request = buildLiveTestRequest({
        entityType: 'character',
        entityData: sampleCharacter,
        compressionLevel: 'mid' as const,
        bookLanguage: 'de' as const,
        prompt: '',
      });

      const result = await useCase.execute(request);

      expect(result.usedPrompt).toBeDefined();
      expect(result.compressed).toBeDefined();
      expect(result.originalSize).toBeGreaterThan(0);
      expect(result.compressedSize).toBeDefined();
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('compresses data at high level', async () => {
      logLiveTestStart('Entity Compression (High)');

      const { CompressEntityUseCase } = await import(
        '@/usecases/ai-usecases/compression/compress-entity.usecase'
      );

      const useCase = new CompressEntityUseCase();

      const request = buildLiveTestRequest({
        entityType: 'character',
        entityData: sampleCharacter,
        compressionLevel: 'high' as const,
        bookLanguage: 'de' as const,
        prompt: '',
      });

      const result = await useCase.execute(request);

      logLiveTestResult(result);

      expect(result.compressed).toBeDefined();
      expect(result.originalSize).toBeGreaterThan(0);
      expect(result.compressedSize).toBeGreaterThan(0);
      expect(result.reductionPercentage).toBeGreaterThan(0);

      console.log(`\n📦 Compression Result:`);
      console.log(`   Original: ${result.originalSize} chars`);
      console.log(`   Compressed: ${result.compressedSize} chars`);
      console.log(`   Reduction: ${result.reductionPercentage.toFixed(1)}%`);
      console.log(`   Content: ${result.compressed.substring(0, 100)}...`);
    });

    it('compresses setting data', async () => {
      logLiveTestStart('Setting Compression');

      const { CompressEntityUseCase } = await import(
        '@/usecases/ai-usecases/compression/compress-entity.usecase'
      );

      const useCase = new CompressEntityUseCase();

      const setting = {
        name: 'Der Zauberwald',
        description: 'Ein mystischer Wald am Fuße des Feuervulkans, in dem die Zeit anders verläuft. Hier leben magische Kreaturen in Harmonie mit der Natur.',
        location: 'Östliche Fantasiewelt',
        timePeriod: 'Zeitlos - die Jahreszeiten wechseln nach dem Willen des Waldes',
        atmosphere: {
          mood: 'Mystisch und friedlich',
          sensoryDetails: ['Leuchtende Pilze', 'Singende Bäume', 'Nebel am Morgen'],
          thematicElements: ['Natur-Magie', 'Harmonie', 'Versteckte Weisheit'],
        },
      };

      const request = buildLiveTestRequest({
        entityType: 'setting',
        entityData: setting,
        compressionLevel: 'mid' as const,
        bookLanguage: 'de' as const,
        prompt: '',
      });

      const result = await useCase.execute(request);

      logLiveTestResult(result);

      expect(result.compressed).toBeDefined();
      expect(result.reductionPercentage).toBeGreaterThan(0);

      console.log(`\n🏞️ Setting Compression:`);
      console.log(`   Reduction: ${result.reductionPercentage.toFixed(1)}%`);
    });
  });
});

// ============================================================================
// SYNONYM SUGGESTION USECASE TESTS
// ============================================================================

describe('CreateSynonymSuggestionUseCase (Integration)', () => {
  describe('Prompt generation', () => {
    it('generates prompt for German word', async () => {
      const { CreateSynonymSuggestionUseCase } = await import(
        '@/usecases/ai-usecases/text-improvement/create-synonym-suggestion.usecase'
      );

      const useCase = new CreateSynonymSuggestionUseCase();

      const request = buildLiveTestRequest({
        text: 'Das Buch war gut. Die Geschichte war wirklich gut erzählt.',
        wordToReplace: 'gut',
        bookLanguage: 'de' as const,
        prompt: '',
      });

      const result = await useCase.execute(request);

      expect(result.originalWord).toBe('gut');
      expect(result.suggestions).toBeDefined();
    });

    it('handles context parameter', async () => {
      const { CreateSynonymSuggestionUseCase } = await import(
        '@/usecases/ai-usecases/text-improvement/create-synonym-suggestion.usecase'
      );

      const useCase = new CreateSynonymSuggestionUseCase();

      const request = buildLiveTestRequest({
        text: 'Der Drache flog schnell durch die Luft.',
        wordToReplace: 'schnell',
        context: 'Fantasy-Kinderbuch für 6-10 Jahre',
        bookLanguage: 'de' as const,
        prompt: '',
      });

      const result = await useCase.execute(request);

      expect(result.originalWord).toBe('schnell');
      expect(result.suggestions).toBeDefined();
    });
  });

  describe('Live LLM Test', () => {
    beforeAll(() => {
      validateLiveLLMEnvironment();
    });

    it('suggests synonyms from LLM', async () => {
      logLiveTestStart('Synonym Suggestion');

      const { CreateSynonymSuggestionUseCase } = await import(
        '@/usecases/ai-usecases/text-improvement/create-synonym-suggestion.usecase'
      );

      const useCase = new CreateSynonymSuggestionUseCase();

      const request = buildLiveTestRequest({
        text: 'Der Drache flog schön durch den Himmel. Die Landschaft unter ihm war schön.',
        wordToReplace: 'schön',
        context: 'Fantasy-Kinderbuch',
        bookLanguage: 'de' as const,
        prompt: '',
      });

      const result = await useCase.execute(request);

      logLiveTestResult(result);

      expect(result.originalWord).toBe('schön');
      expect(result.suggestions).toBeDefined();
      expect(result.suggestions.length).toBeGreaterThan(0);

      console.log(`\n📝 Synonyms for "${result.originalWord}":`);
      result.suggestions.forEach((s, i) => {
        console.log(`   ${i + 1}. ${s.synonym} (${s.nuance})`);
      });

      if (result.contextExplanation) {
        console.log(`\n💡 Context: ${result.contextExplanation}`);
      }
    });

    it('suggests synonyms for English text', async () => {
      logLiveTestStart('Synonym Suggestion (English)');

      const { CreateSynonymSuggestionUseCase } = await import(
        '@/usecases/ai-usecases/text-improvement/create-synonym-suggestion.usecase'
      );

      const useCase = new CreateSynonymSuggestionUseCase();

      const request = buildLiveTestRequest({
        text: 'The dragon was big. Really big. The biggest dragon ever.',
        wordToReplace: 'big',
        context: 'Fantasy story',
        bookLanguage: 'en' as const,
        prompt: '',
      });

      const result = await useCase.execute(request);

      logLiveTestResult(result);

      expect(result.originalWord).toBe('big');
      expect(result.suggestions.length).toBeGreaterThan(0);

      console.log(`\n📝 Synonyms for "${result.originalWord}" (EN):`);
      result.suggestions.forEach((s, i) => {
        console.log(`   ${i + 1}. ${s.synonym} (${s.nuance})`);
      });
    });
  });
});
