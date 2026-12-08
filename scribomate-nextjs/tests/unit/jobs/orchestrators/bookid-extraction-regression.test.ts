/**
 * Anti-regression: forbid the inline `(input as { bookId? }).bookId` pattern
 * in the LLM and Pipeline orchestrators.
 *
 * History: this exact pattern was the root cause of a past bug where
 * `bill_usage_logs.book_id` ended up null because nested
 * `scribomateBookData.bookId` callers were silently ignored. The fix routes
 * both orchestrators through `extractBookId`, which falls back to the nested
 * form (and, for the Pipeline orchestrator, to the parent pipeline's bookId).
 *
 * This test re-fails the moment someone copy-pastes the old pattern back in.
 * It is intentionally a textual lint over the source — fast, no mocks, and
 * the failure message points directly at the regression.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(process.cwd(), 'src/lib/services/jobs');

const FORBIDDEN_PATTERNS: RegExp[] = [
  // The exact shape of the old buggy extraction. If you need to read bookId
  // from input, use `extractBookId(input)` (and `extractBookId(input, parent)`
  // for pipeline children).
  /\(\s*(?:input|childInput)\s+as\s+\{\s*bookId\?:\s*string\s*\|\s*null\s*\}\s*\)\.bookId/,
];

const ORCHESTRATOR_FILES = ['LLMJobOrchestrator.ts', 'PipelineJobOrchestrator.ts'];

describe('Orchestrators — bookId extraction', () => {
  for (const file of ORCHESTRATOR_FILES) {
    it(`${file} routes bookId through extractBookId (no inline cast pattern)`, () => {
      const content = readFileSync(join(SRC, file), 'utf-8');

      for (const pattern of FORBIDDEN_PATTERNS) {
        expect(
          content,
          `\n\n${file} contains the forbidden inline pattern \`${pattern.source}\`.\n` +
            'Use the `extractBookId` helper instead — it handles top-level + ' +
            'nested scribomateBookData.bookId + (for pipeline children) the ' +
            'parent pipeline fallback.\n',
        ).not.toMatch(pattern);
      }

      // Positive assertion: the helper IS imported + used.
      expect(content, `${file} should import extractBookId`).toMatch(
        /import\s+\{[^}]*\bextractBookId\b[^}]*\}\s+from\s+['"]\.\/extractBookId['"]/,
      );
      expect(content, `${file} should call extractBookId at least once`).toMatch(
        /\bextractBookId\s*\(/,
      );
    });
  }

  it('PipelineJobOrchestrator threads parentBookId into spawnChild', () => {
    // Children whose schema does not declare `bookId` (e.g. illustrated-book-lite
    // `:char-prompt`, `:moment`, `:moment-prompt`) must inherit from the
    // pipeline parent. spawnChild therefore needs `parentBookId` as a
    // parameter, and runPipeline must pass it.
    const content = readFileSync(join(SRC, 'PipelineJobOrchestrator.ts'), 'utf-8');
    expect(content, 'spawnChild signature must accept parentBookId').toMatch(
      /spawnChild[\s\S]*?parentBookId:\s*string\s*\|\s*null/,
    );
    expect(content, 'extractBookId(childInput, parentBookId) chain').toMatch(
      /extractBookId\s*\(\s*childInput\s*,\s*parentBookId\s*\)/,
    );
  });
});
