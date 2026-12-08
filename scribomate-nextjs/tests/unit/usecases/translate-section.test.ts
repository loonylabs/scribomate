/**
 * TranslateSectionUseCase Unit Tests
 * Tests formatUserMessage and createResult methods
 */

import { describe, it, expect } from 'vitest';

// We need to access protected methods, so we test via the exported singleton
// and use bracket notation for protected method access
import { translateSectionUseCase } from '@/usecases/ai-usecases/translation/translate-section.usecase';

describe('TranslateSectionUseCase', () => {
  describe('formatUserMessage', () => {
    it('should format prompt with source and target locale', () => {
      const message = (translateSectionUseCase as any).formatUserMessage({
        sourceText: 'Es war einmal ein dunkler Wald.',
        sourceName: 'Der dunkle Wald',
        sourceLocale: 'de',
        targetLocale: 'en',
      });

      expect(message).toContain('DE to EN');
      expect(message).toContain('Es war einmal ein dunkler Wald.');
      expect(message).toContain('Der dunkle Wald');
      expect(message).toContain('translatedName');
      expect(message).toContain('translatedContent');
    });

    it('should include all rules in the prompt', () => {
      const message = (translateSectionUseCase as any).formatUserMessage({
        sourceText: 'Test text',
        sourceName: 'Test name',
        sourceLocale: 'en',
        targetLocale: 'fr',
      });

      expect(message).toContain('Preserve all paragraph breaks');
      expect(message).toContain('proper nouns');
      expect(message).toContain('Do NOT add or remove content');
    });
  });

  describe('createResult', () => {
    it('should parse valid JSON response', () => {
      const jsonResponse = JSON.stringify({
        translatedName: 'The Dark Forest',
        translatedContent: 'Once upon a time there was a dark forest.',
      });

      const result = (translateSectionUseCase as any).createResult(
        jsonResponse,
        'test-prompt',
        undefined,
      );

      expect(result.translatedName).toBe('The Dark Forest');
      expect(result.translatedContent).toBe('Once upon a time there was a dark forest.');
    });

    it('should handle markdown code fences in response', () => {
      const response = '```json\n{"translatedName":"The Forest","translatedContent":"Content here."}\n```';

      const result = (translateSectionUseCase as any).createResult(
        response,
        'test-prompt',
      );

      expect(result.translatedName).toBe('The Forest');
      expect(result.translatedContent).toBe('Content here.');
    });

    it('should fallback gracefully on invalid JSON', () => {
      const result = (translateSectionUseCase as any).createResult(
        'This is not JSON, just translated text.',
        'test-prompt',
      );

      expect(result.translatedName).toBe('');
      expect(result.translatedContent).toBe('This is not JSON, just translated text.');
    });

    it('should handle empty fields in JSON response', () => {
      const jsonResponse = JSON.stringify({
        translatedName: '',
        translatedContent: '',
      });

      const result = (translateSectionUseCase as any).createResult(
        jsonResponse,
        'test-prompt',
      );

      expect(result.translatedName).toBe('');
      expect(result.translatedContent).toBe('');
    });
  });

  describe('useCase property', () => {
    it('should have correct useCase identifier', () => {
      expect((translateSectionUseCase as any).useCase).toBe('translate-section');
    });
  });

  describe('getEntityName', () => {
    it('should return section-translation', () => {
      expect((translateSectionUseCase as any).getEntityName()).toBe('section-translation');
    });
  });
});
