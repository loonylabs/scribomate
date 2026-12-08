/**
 * Unit tests for `extractBookId` — the defensive bookId-extraction helper
 * used by both Job orchestrators.
 *
 * Bug class this guards against: "bookId silently lost in sys_jobs_llm and
 * bill_usage_logs" — historically caused by callers sending bookId nested
 * (`scribomateBookData.bookId`) while the orchestrator only read top-level.
 */

import { describe, it, expect } from 'vitest';
import { extractBookId } from '@/lib/services/jobs/extractBookId';

const BOOK_A = '11111111-1111-1111-1111-111111111111';
const BOOK_B = '22222222-2222-2222-2222-222222222222';
const PARENT = '33333333-3333-3333-3333-333333333333';

describe('extractBookId', () => {
  it('returns top-level bookId when present', () => {
    expect(extractBookId({ bookId: BOOK_A })).toBe(BOOK_A);
  });

  it('falls back to nested scribomateBookData.bookId when top-level is missing', () => {
    expect(extractBookId({ scribomateBookData: { bookId: BOOK_A } })).toBe(BOOK_A);
  });

  it('top-level wins over nested when both are set', () => {
    expect(
      extractBookId({ bookId: BOOK_A, scribomateBookData: { bookId: BOOK_B } }),
    ).toBe(BOOK_A);
  });

  it('uses the fallback when neither top-level nor nested is set', () => {
    expect(extractBookId({ model: 'foo' }, PARENT)).toBe(PARENT);
  });

  it('returns null when no bookId anywhere and no fallback', () => {
    expect(extractBookId({ model: 'foo' })).toBeNull();
    expect(extractBookId({})).toBeNull();
  });

  it('survives null / undefined input gracefully', () => {
    expect(extractBookId(null)).toBeNull();
    expect(extractBookId(undefined)).toBeNull();
    expect(extractBookId(null, PARENT)).toBe(PARENT);
  });

  it('treats explicit null bookId as "missing" and continues the chain', () => {
    // A request body where bookId is explicitly null (not undefined) should
    // still fall through to the nested form / fallback. This matches what
    // JSON deserialization produces when the field is `null`.
    expect(extractBookId({ bookId: null, scribomateBookData: { bookId: BOOK_A } })).toBe(BOOK_A);
    expect(extractBookId({ bookId: null }, PARENT)).toBe(PARENT);
  });

  it('survives non-object input shapes (defensive)', () => {
    expect(extractBookId('not an object')).toBeNull();
    expect(extractBookId(42)).toBeNull();
    expect(extractBookId([])).toBeNull();
  });
});
