/**
 * Unit tests for GenerateBookTiktokUseCase.
 *
 * Covers prompt shape and createResult parsing — strict on hashtag cap (5)
 * and on the appUrl rendering inside the CTA hint of the prompt.
 */

import { describe, it, expect } from 'vitest';
import {
  GenerateBookTiktokUseCase,
  type BookTiktokInput,
  type GenerateBookTiktokResult,
} from '@/usecases/ai-usecases/seo/generate-book-tiktok.usecase';

class TestableTiktokUseCase extends GenerateBookTiktokUseCase {
  formatForTest(input: BookTiktokInput, locale: 'de' | 'en'): string {
    (this as unknown as { _currentLocale: string })._currentLocale = locale;
    return this.formatUserMessage(input);
  }

  parseForTest(content: string): GenerateBookTiktokResult {
    // `modelConfig` is a getter on the base class — define a local override
    // so `this.modelConfig.name` resolves to a stub during the test.
    Object.defineProperty(this, 'modelConfig', {
      value: { name: 'test-model' },
      configurable: true,
    });
    return this.createResult(content, 'used-prompt');
  }

  /** Expose the parse-error flag set instead of throwing. */
  getLastParseError(): string | undefined {
    return (this as unknown as { _lastParseError?: string })._lastParseError;
  }
}

function baseInput(overrides: Partial<BookTiktokInput> = {}): BookTiktokInput {
  return {
    bookTitle: 'Siggis großes Gartenabenteuer',
    storyPremise: 'Eine kleine neugierige Katze entdeckt magische Geheimnisse im Garten.',
    audience: 'Kinder 4-8',
    channelName: 'Scribomate Kids',
    targetAgeGroup: '4-6',
    ...overrides,
  };
}

describe('GenerateBookTiktokUseCase — prompt shape', () => {
  const useCase = new TestableTiktokUseCase();

  it('includes core context blocks and the CTA url', () => {
    const prompt = useCase.formatForTest(baseInput({ appUrl: 'scribomate.ai' }), 'de');
    expect(prompt).toContain('BUCH-INFORMATIONEN');
    expect(prompt).toContain('Siggis großes Gartenabenteuer');
    expect(prompt).toContain('STORY-INHALT');
    expect(prompt).toContain('scribomate.ai');
    expect(prompt).toContain('overlayHook');
    expect(prompt).toContain('overlayCta');
    expect(prompt).toContain('caption');
    expect(prompt).toContain('hashtags');
  });

  it('strips http(s) prefix from appUrl in the prompt', () => {
    const prompt = useCase.formatForTest(baseInput({ appUrl: 'https://scribomate.ai' }), 'de');
    expect(prompt).toContain('scribomate.ai');
    // The cleaned form is what's referenced in the example CTA
    expect(prompt).toMatch(/auf scribomate\.ai/);
  });

  it('falls back to scribomate.ai when no appUrl is provided', () => {
    const prompt = useCase.formatForTest(baseInput(), 'de');
    expect(prompt).toContain('scribomate.ai');
  });

  it('produces an English prompt when locale is en', () => {
    const prompt = useCase.formatForTest(baseInput(), 'en');
    expect(prompt).toContain('BOOK INFORMATION');
    expect(prompt).toContain('REQUIREMENTS');
    expect(prompt).not.toContain('BUCH-INFORMATIONEN');
  });
});

describe('GenerateBookTiktokUseCase — createResult parsing', () => {
  const useCase = new TestableTiktokUseCase();

  it('parses a valid JSON response and trims fields to limits', () => {
    const json = JSON.stringify({
      overlayHook: 'Das neue Lieblings-Hörspiel für Unterwegs oder zum Einschlafen 🌙🎧',
      overlayCta: 'ganzes Hörspiel auf scribomate.ai',
      caption: 'Eine ruhige Geschichte für kleine Träumer 🎧',
      hashtags: ['#hörspielkinder', '#gutenachtgeschichte', '#siggi'],
    });

    const result = useCase.parseForTest(json);
    expect(useCase.getLastParseError()).toBeUndefined();
    expect(result.seo.overlayHook.length).toBeLessThanOrEqual(80);
    expect(result.seo.overlayCta.length).toBeLessThanOrEqual(60);
    expect(result.seo.caption.length).toBeLessThanOrEqual(150);
    expect(result.seo.hashtags?.length).toBe(3);
  });

  it('caps hashtags at 5 even if the model produced more', () => {
    const json = JSON.stringify({
      overlayHook: 'Hook',
      overlayCta: 'CTA',
      caption: 'Caption',
      hashtags: ['#a', '#b', '#c', '#d', '#e', '#f', '#g'],
    });

    const result = useCase.parseForTest(json);
    expect(result.seo.hashtags?.length).toBe(5);
    expect(result.seo.hashtags).toEqual(['#a', '#b', '#c', '#d', '#e']);
  });

  it('prepends "#" to hashtags that omit it', () => {
    const json = JSON.stringify({
      overlayHook: 'Hook',
      overlayCta: 'CTA',
      caption: 'Caption',
      hashtags: ['hörspiel', '#kids', 'einschlafen'],
    });

    const result = useCase.parseForTest(json);
    expect(result.seo.hashtags).toEqual(['#hörspiel', '#kids', '#einschlafen']);
  });

  it('handles markdown-wrapped JSON', () => {
    const json = '```json\n' + JSON.stringify({
      overlayHook: 'Hook',
      overlayCta: 'CTA',
      caption: 'Caption',
      hashtags: ['#a'],
    }) + '\n```';

    const result = useCase.parseForTest(json);
    expect(useCase.getLastParseError()).toBeUndefined();
    expect(result.seo.overlayHook).toBe('Hook');
  });

  it('signals a parse error when required fields are missing', () => {
    const json = JSON.stringify({
      overlayHook: 'Hook',
      // overlayCta missing
      caption: 'Caption',
    });

    useCase.parseForTest(json);
    expect(useCase.getLastParseError()).toBeDefined();
    expect(useCase.getLastParseError()).toContain('Missing required TikTok fields');
  });

  it('signals a parse error on invalid JSON', () => {
    useCase.parseForTest('not-json-at-all');
    expect(useCase.getLastParseError()).toBeDefined();
  });
});
