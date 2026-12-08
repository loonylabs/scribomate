/**
 * Tests for YouTubeAutocompleteAdapter (Story kwi01).
 *
 * Focus:
 *  - JSONP response parsing happy path
 *  - malformed/empty responses never throw
 *  - timeout/abort produces an empty result (not a rejection)
 *  - non-OK HTTP status degrades gracefully
 */

import { describe, test, expect, beforeEach, vi, afterEach } from 'vitest';
import { YouTubeAutocompleteAdapter } from '@/lib/keyword-intelligence/adapters/YouTubeAutocompleteAdapter';

describe('YouTubeAutocompleteAdapter', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test('parses a typical JSONP response and assigns ranks by position', async () => {
    const body =
      '["dinosaurier",[["dinosaurier kinderbuch",0],["dinosaurier hörbuch",0],["dinosaurier lied",0]],{"k":1}]';

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(body),
    } as Response);

    const adapter = new YouTubeAutocompleteAdapter();
    const result = await adapter.fetchSuggestions('dinosaurier', 'de', 10);

    expect(result.platform).toBe('youtube');
    expect(result.suggestions).toEqual([
      { keyword: 'dinosaurier kinderbuch', rank: 1 },
      { keyword: 'dinosaurier hörbuch', rank: 2 },
      { keyword: 'dinosaurier lied', rank: 3 },
    ]);
  });

  test('respects the limit parameter', async () => {
    const terms = Array.from({ length: 20 }, (_, i) => `[["term ${i}",0]]`).join(',');
    const body = `["q",[${Array.from({ length: 20 }, (_, i) => `["term ${i}",0]`).join(',')}]]`;
    void terms;

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(body),
    } as Response);

    const adapter = new YouTubeAutocompleteAdapter();
    const result = await adapter.fetchSuggestions('q', 'en', 5);

    expect(result.suggestions).toHaveLength(5);
    expect(result.suggestions[0].rank).toBe(1);
    expect(result.suggestions[4].rank).toBe(5);
  });

  test('returns empty list when query is whitespace', async () => {
    const adapter = new YouTubeAutocompleteAdapter();
    const result = await adapter.fetchSuggestions('   ', 'de');
    expect(result.suggestions).toEqual([]);
  });

  test('returns empty list on non-OK HTTP response', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      text: () => Promise.resolve(''),
    } as Response);

    const adapter = new YouTubeAutocompleteAdapter();
    const result = await adapter.fetchSuggestions('test', 'de');
    expect(result.suggestions).toEqual([]);
  });

  test('returns empty list on fetch abort (timeout simulation)', async () => {
    global.fetch = vi.fn().mockImplementation(
      () =>
        new Promise((_, reject) => {
          setTimeout(() => reject(new DOMException('Aborted', 'AbortError')), 5);
        })
    );

    const adapter = new YouTubeAutocompleteAdapter();
    const result = await adapter.fetchSuggestions('test', 'de');
    expect(result.suggestions).toEqual([]);
  });

  test('returns empty list on malformed JSONP', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve('this is not valid'),
    } as Response);

    const adapter = new YouTubeAutocompleteAdapter();
    const result = await adapter.fetchSuggestions('test', 'de');
    expect(result.suggestions).toEqual([]);
  });

  test('handles JSONP-wrapped responses with leading callback', async () => {
    const body =
      'window.google.ac.h(["query",[["a",0],["b",0]],{"k":1}])';

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(body),
    } as Response);

    const adapter = new YouTubeAutocompleteAdapter();
    const result = await adapter.fetchSuggestions('query', 'de');

    expect(result.suggestions.map((s) => s.keyword)).toEqual(['a', 'b']);
  });

  test('handles response where suggestion entries are plain strings', async () => {
    // Some client modes return `[["term", 0]]` shape; others return `["term"]`.
    // Parser must tolerate both.
    const body = '["q",["alpha","beta","gamma"]]';

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(body),
    } as Response);

    const adapter = new YouTubeAutocompleteAdapter();
    const result = await adapter.fetchSuggestions('q', 'en');

    expect(result.suggestions.map((s) => s.keyword)).toEqual(['alpha', 'beta', 'gamma']);
  });

  test('builds the correct URL with language and query parameters', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve('["q",[]]'),
    } as Response);
    global.fetch = fetchSpy;

    const adapter = new YouTubeAutocompleteAdapter();
    await adapter.fetchSuggestions('kinder', 'de');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const calledUrl = fetchSpy.mock.calls[0][0] as string;
    expect(calledUrl).toContain('client=youtube');
    expect(calledUrl).toContain('ds=yt');
    expect(calledUrl).toContain('hl=de');
    expect(calledUrl).toContain('q=kinder');
  });
});
