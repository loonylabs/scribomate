/**
 * R42 / lj02 — Unit tests for the idempotency hash
 *
 * The DB lookup (findActiveSimilarLLMJob) is exercised by the integration
 * tests in tests/integration/db/. Here we lock down the stable JSON hash
 * so refactors that change key ordering or whitespace cannot silently
 * break idempotency-dedup.
 */

import { describe, it, expect } from 'vitest';
import { hashJSON } from '@/lib/services/jobs/idempotency';

describe('hashJSON', () => {
  it('produces the same hash for objects with different key order', () => {
    const a = { name: 'Alice', age: 30 };
    const b = { age: 30, name: 'Alice' };
    expect(hashJSON(a)).toBe(hashJSON(b));
  });

  it('preserves array order (different order → different hash)', () => {
    expect(hashJSON([1, 2, 3])).not.toBe(hashJSON([3, 2, 1]));
  });

  it('handles nested objects with sorted keys recursively', () => {
    const a = { user: { id: 1, name: 'X' }, locale: 'de' };
    const b = { locale: 'de', user: { name: 'X', id: 1 } };
    expect(hashJSON(a)).toBe(hashJSON(b));
  });

  it('drops `undefined` properties (matches JSON.stringify semantics)', () => {
    const a = { x: 1, y: undefined };
    const b = { x: 1 };
    expect(hashJSON(a)).toBe(hashJSON(b));
  });

  it('treats null and missing keys as different', () => {
    const a = { x: null };
    const b = {};
    expect(hashJSON(a)).not.toBe(hashJSON(b));
  });

  it('produces different hashes for distinct primitives', () => {
    expect(hashJSON('1')).not.toBe(hashJSON(1));
    expect(hashJSON(true)).not.toBe(hashJSON('true'));
    expect(hashJSON(0)).not.toBe(hashJSON(false));
  });

  it('returns a 64-char hex string (SHA-256)', () => {
    const hash = hashJSON({ test: 'value' });
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic for complex realistic prompt input', () => {
    const input = {
      prompt: 'Erstelle ein Genre',
      bookLanguage: 'de',
      model: 'gemini-3-flash-preview',
      bookData: {
        book: {
          bookType: 'Kinderbuch',
          characters: [{ name: 'Flamme', traits: ['mutig', 'neugierig'] }],
        },
      },
    };
    expect(hashJSON(input)).toBe(hashJSON(structuredClone(input)));
  });
});
