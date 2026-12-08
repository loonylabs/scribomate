/**
 * Guard: the premium LLM tier (gemini-3.8-flash, migration
 * 20261015210000) needs @loonylabs/llm-middleware >= 2.32.1.
 *
 * 3.7+ Flash rejects thinkingLevel MINIMAL with an API validation error (Google
 * model page, checked 2026-10-15). `generate-whiteboard-story-concept` runs on
 * premium with reasoningEffort 'none', which older middleware sends as MINIMAL —
 * every call would fail. This test reads the INSTALLED middleware, so it stays
 * red until the dependency is bumped.
 */
import { describe, it, expect } from 'vitest';
import { clampThinkingLevelForModel } from '@loonylabs/llm-middleware/dist/middleware/services/llm/providers/gemini/gemini-base.provider';

describe('installed llm-middleware vs gemini-3.8-flash', () => {
  it('never sends thinking level MINIMAL to gemini-3.8-flash', () => {
    expect(clampThinkingLevelForModel('MINIMAL', 'gemini-3.8-flash')).toBe('LOW');
  });

  it('keeps MINIMAL for the superBudget model gemini-3.1-flash-lite', () => {
    expect(clampThinkingLevelForModel('MINIMAL', 'gemini-3.1-flash-lite')).toBe('MINIMAL');
  });
});
