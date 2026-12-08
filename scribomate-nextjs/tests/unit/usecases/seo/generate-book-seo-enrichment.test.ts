/**
 * Prompt-integration tests for the SEO UseCase (Story kwi05).
 *
 * We use the protected `formatUserMessage` to inspect the final prompt
 * string. Access to the protected method is via a thin subclass cast,
 * keeping the public surface of GenerateBookSeoUseCase unchanged.
 */

import { describe, it, expect } from 'vitest';
import { GenerateBookSeoUseCase, type BookSeoInput } from '@/usecases/ai-usecases/seo/generate-book-seo.usecase';

class TestableBookSeoUseCase extends GenerateBookSeoUseCase {
  /**
   * Expose the protected method AND set the current locale which
   * `formatUserMessage` reads from an instance field via the base class.
   */
  formatForTest(input: BookSeoInput, locale: 'de' | 'en'): string {
    // `_currentLocale` is a protected field on the base class.
    (this as unknown as { _currentLocale: string })._currentLocale = locale;
    return this.formatUserMessage(input);
  }
}

function baseInput(overrides: Partial<BookSeoInput> = {}): BookSeoInput {
  return {
    bookTitle: 'Der mutige Drache',
    genre: 'Fantasy',
    ...overrides,
  };
}

describe('GenerateBookSeoUseCase — enrichment block', () => {
  const useCase = new TestableBookSeoUseCase();

  it('omits the enrichment block entirely when no keywords are supplied (regression safety)', () => {
    const prompt = useCase.formatForTest(baseInput(), 'de');
    expect(prompt).not.toContain('DATEN-BASIERTE KEYWORDS');
    expect(prompt).not.toContain('FOKUS-KEYWORDS');
    expect(prompt).not.toContain('BEVORZUGTE KEYWORDS');
  });

  it('injects the mandatory-only block when user keywords are present', () => {
    const prompt = useCase.formatForTest(
      baseInput({
        mandatoryKeywords: [
          { keyword: 'drache', score: 85 },
          { keyword: 'kinderbuch', score: 0 },
        ],
      }),
      'de'
    );
    expect(prompt).toContain('DATEN-BASIERTE KEYWORDS');
    expect(prompt).toContain('FOKUS-KEYWORDS');
    expect(prompt).toContain('TITEL-REGEL');
    expect(prompt).toContain('"drache"');
    expect(prompt).toContain('Score: 85/100');
    expect(prompt).toContain('"kinderbuch"');
    // No score for unscored keyword
    expect(prompt).not.toContain('"kinderbuch" (Score:');
    expect(prompt).not.toContain('BEVORZUGTE KEYWORDS');
  });

  it('injects both mandatory + suggested blocks when both are provided', () => {
    const prompt = useCase.formatForTest(
      baseInput({
        mandatoryKeywords: [{ keyword: 'drache', score: 75 }],
        suggestedKeywords: [
          { keyword: 'gute nacht geschichte', score: 85 },
          { keyword: 'einhorn kinderbuch', score: 72 },
        ],
      }),
      'de'
    );
    expect(prompt).toContain('FOKUS-KEYWORDS');
    expect(prompt).toContain('BEVORZUGTE KEYWORDS');
    expect(prompt).toContain('"gute nacht geschichte"');
    expect(prompt).toContain('Score: 85/100');
    expect(prompt).toContain('Score: 72/100');
  });

  it('caps suggested keywords at 15 entries', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      keyword: `kw${i}`,
      score: 90 - i,
    }));
    const prompt = useCase.formatForTest(
      baseInput({ suggestedKeywords: many }),
      'de'
    );
    // The first 15 should be included.
    expect(prompt).toContain('"kw0"');
    expect(prompt).toContain('"kw14"');
    // Items beyond 15 should be skipped.
    expect(prompt).not.toContain('"kw15"');
    expect(prompt).not.toContain('"kw29"');
  });

  it('uses English strings when locale is "en"', () => {
    const prompt = useCase.formatForTest(
      baseInput({
        mandatoryKeywords: [{ keyword: 'dragon', score: 80 }],
        suggestedKeywords: [{ keyword: 'bedtime story', score: 80 }],
      }),
      'en'
    );
    expect(prompt).toContain('DATA-DRIVEN KEYWORDS');
    expect(prompt).toContain('FOCUS KEYWORDS');
    expect(prompt).toContain('TITLE RULE');
    expect(prompt).toContain('PREFERRED KEYWORDS');
    expect(prompt).toContain('"dragon"');
    expect(prompt).toContain('"bedtime story"');
  });

  it('places enrichment block before TUBEBUDDY rules section', () => {
    const prompt = useCase.formatForTest(
      baseInput({ mandatoryKeywords: [{ keyword: 'drache', score: 90 }] }),
      'de'
    );
    const enrichmentIdx = prompt.indexOf('DATEN-BASIERTE KEYWORDS');
    const tubebuddyIdx = prompt.indexOf('TUBEBUDDY SEO-REGELN');
    expect(enrichmentIdx).toBeGreaterThan(-1);
    expect(tubebuddyIdx).toBeGreaterThan(-1);
    expect(enrichmentIdx).toBeLessThan(tubebuddyIdx);
  });
});
