/**
 * Unit tests for GenerateBookInstagramUseCase.
 *
 * Covers prompt shape (must NOT contain a domain in the CTA hint —
 * Instagram convention is "link in bio") and createResult parsing,
 * including the hard 5-hashtag cap (Instagram limit since Dec 2025).
 */

import { describe, it, expect } from 'vitest';
import {
  GenerateBookInstagramUseCase,
  type BookInstagramInput,
  type GenerateBookInstagramResult,
} from '@/usecases/ai-usecases/seo/generate-book-instagram.usecase';

class TestableInstagramUseCase extends GenerateBookInstagramUseCase {
  formatForTest(input: BookInstagramInput, locale: 'de' | 'en'): string {
    (this as unknown as { _currentLocale: string })._currentLocale = locale;
    return this.formatUserMessage(input);
  }

  parseForTest(content: string): GenerateBookInstagramResult {
    Object.defineProperty(this, 'modelConfig', {
      value: { name: 'test-model' },
      configurable: true,
    });
    return this.createResult(content, 'used-prompt');
  }

  getLastParseError(): string | undefined {
    return (this as unknown as { _lastParseError?: string })._lastParseError;
  }
}

function baseInput(overrides: Partial<BookInstagramInput> = {}): BookInstagramInput {
  return {
    bookTitle: 'Siggis großes Gartenabenteuer',
    storyPremise: 'Eine kleine neugierige Katze entdeckt magische Geheimnisse im Garten.',
    audience: 'Kinder 4-8',
    channelName: 'Scribomate Kids',
    targetAgeGroup: '4-6',
    ...overrides,
  };
}

describe('GenerateBookInstagramUseCase — prompt shape', () => {
  const useCase = new TestableInstagramUseCase();

  it('uses "Link in Bio" CTA convention, NOT a domain', () => {
    const prompt = useCase.formatForTest(baseInput(), 'de');
    expect(prompt).toContain('Link in Bio');
    // Anti-regression: no scribomate.ai in CTA examples — Instagram should not show a domain.
    // The string may appear in the channel context, but the CTA example must reference Bio.
    const ctaSection = prompt.slice(prompt.indexOf('overlayCta'));
    expect(ctaSection).toContain('Link in Bio');
    expect(ctaSection).not.toMatch(/auf scribomate\.ai/);
  });

  it('mentions the Instagram 5-hashtag hard cap', () => {
    const prompt = useCase.formatForTest(baseInput(), 'de');
    expect(prompt).toContain('Instagram hartes Limit von 5');
  });

  it('produces an English prompt when locale is en', () => {
    const prompt = useCase.formatForTest(baseInput(), 'en');
    expect(prompt).toContain('BOOK INFORMATION');
    expect(prompt).toContain('link in bio');
    expect(prompt).not.toContain('BUCH-INFORMATIONEN');
  });
});

describe('GenerateBookInstagramUseCase — createResult parsing', () => {
  const useCase = new TestableInstagramUseCase();

  it('parses valid JSON and respects field limits', () => {
    const json = JSON.stringify({
      overlayHook: 'Das neue Lieblings-Hörspiel für Unterwegs 🎧',
      overlayCta: 'Ganzes Hörspiel im Link in Bio',
      caption: 'Eine ruhige Geschichte für kleine Träumer 🎧',
      hashtags: ['#hörspielkinder', '#gutenachtgeschichte'],
    });

    const result = useCase.parseForTest(json);
    expect(useCase.getLastParseError()).toBeUndefined();
    expect(result.seo.overlayHook.length).toBeLessThanOrEqual(80);
    expect(result.seo.overlayCta.length).toBeLessThanOrEqual(60);
    expect(result.seo.caption.length).toBeLessThanOrEqual(150);
    expect(result.seo.hashtags?.length).toBe(2);
  });

  it('caps hashtags at the Instagram hard limit of 5', () => {
    const json = JSON.stringify({
      overlayHook: 'H',
      overlayCta: 'C',
      caption: 'C',
      hashtags: ['#1', '#2', '#3', '#4', '#5', '#6', '#7', '#8'],
    });

    const result = useCase.parseForTest(json);
    expect(result.seo.hashtags?.length).toBe(5);
  });

  it('omits hashtags field when the array would be empty', () => {
    const json = JSON.stringify({
      overlayHook: 'H',
      overlayCta: 'C',
      caption: 'C',
      hashtags: [],
    });

    const result = useCase.parseForTest(json);
    expect(result.seo.hashtags).toBeUndefined();
  });

  it('signals a parse error on missing required fields', () => {
    const json = JSON.stringify({ overlayHook: 'H', caption: 'C' });
    useCase.parseForTest(json);
    expect(useCase.getLastParseError()).toBeDefined();
  });
});
