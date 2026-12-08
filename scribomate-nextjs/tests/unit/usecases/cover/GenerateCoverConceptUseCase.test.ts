/**
 * Tests for GenerateCoverConceptUseCase
 *
 * Validates prompt formatting, result parsing, and fallback handling
 * for cover concept generation.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { describe, test, expect } from 'vitest';
import {
  buildCoverConceptUserMessage,
  getCoverConceptSystemMessage,
  type CoverConceptInput,
} from '@/lib/ai/prompts/illustration/cover-concept.prompts';

describe('Cover Concept Prompts', () => {
  describe('getCoverConceptSystemMessage', () => {
    test('returns a non-empty system message', () => {
      const message = getCoverConceptSystemMessage();
      expect(message).toBeTruthy();
      expect(message.length).toBeGreaterThan(100);
    });

    test('includes cover design principles', () => {
      const message = getCoverConceptSystemMessage();
      expect(message).toContain('COVER DESIGN PRINCIPLES');
    });

    test('instructs JSON output format', () => {
      const message = getCoverConceptSystemMessage();
      expect(message).toContain('JSON only');
    });

    test('mentions thumbnail readability', () => {
      const message = getCoverConceptSystemMessage();
      expect(message).toContain('thumbnail');
    });
  });

  describe('buildCoverConceptUserMessage', () => {
    const fullInput: CoverConceptInput = {
      title: 'Der kleine Drache',
      genre: 'Fantasy',
      protagonistDescription: 'Ein grüner Drache mit blauen Augen',
      settingDescription: 'Ein verzauberter Wald mit Pilzen',
      tone: 'warm and adventurous',
      bookLanguage: 'de',
    };

    test('includes book title', () => {
      const message = buildCoverConceptUserMessage(fullInput);
      expect(message).toContain('Der kleine Drache');
    });

    test('includes genre', () => {
      const message = buildCoverConceptUserMessage(fullInput);
      expect(message).toContain('Fantasy');
    });

    test('includes protagonist description', () => {
      const message = buildCoverConceptUserMessage(fullInput);
      expect(message).toContain('grüner Drache');
    });

    test('includes setting description', () => {
      const message = buildCoverConceptUserMessage(fullInput);
      expect(message).toContain('verzauberter Wald');
    });

    test('includes book language context', () => {
      const message = buildCoverConceptUserMessage(fullInput);
      expect(message).toContain('German');
    });

    test('handles English language', () => {
      const enInput = { ...fullInput, bookLanguage: 'en' as const };
      const message = buildCoverConceptUserMessage(enInput);
      expect(message).toContain('English');
    });

    test('handles missing optional fields gracefully', () => {
      const minimalInput: CoverConceptInput = {
        title: 'My Book',
        genre: 'Adventure',

        bookLanguage: 'en',
      };
      const message = buildCoverConceptUserMessage(minimalInput);
      expect(message).toContain('My Book');
      expect(message).toContain('Adventure');
      // Should not contain protagonist/setting sections
      expect(message).not.toContain('PROTAGONIST:');
      expect(message).not.toContain('SETTING:');
    });

    test('requests JSON output format', () => {
      const message = buildCoverConceptUserMessage(fullInput);
      expect(message).toContain('coverPrompt');
      expect(message).toContain('colorPalette');
      expect(message).toContain('mood');
      expect(message).toContain('composition');
      expect(message).toContain('titlePlacement');
    });

    test('handles tone when provided', () => {
      const message = buildCoverConceptUserMessage(fullInput);
      expect(message).toContain('warm and adventurous');
    });

    test('omits tone section when not provided', () => {
      const noToneInput: CoverConceptInput = {
        title: 'Test',
        genre: 'Test',

        bookLanguage: 'en',
      };
      const message = buildCoverConceptUserMessage(noToneInput);
      expect(message).not.toContain('TONE:');
    });
  });
});

describe('GenerateCoverConceptUseCase Config', () => {
  test('use case ID is registered in usecase.config', async () => {
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    expect(USE_CASE_CONFIG['generate-cover-concept']).toBeDefined();
  });

  test('config has correct maxTokens', async () => {
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    expect(USE_CASE_CONFIG['generate-cover-concept'].maxTokens).toBe(4096);
  });

  test('config has creative temperature', async () => {
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    expect(USE_CASE_CONFIG['generate-cover-concept'].defaultTemperature).toBe('creative');
  });

  test('config has retries enabled', async () => {
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    expect(USE_CASE_CONFIG['generate-cover-concept'].retries).toBe(2);
  });

  test('cover image config is registered', async () => {
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    expect(USE_CASE_CONFIG['generate-cover-image']).toBeDefined();
    expect(USE_CASE_CONFIG['generate-cover-image'].maxTokens).toBe(1000);
  });
});
