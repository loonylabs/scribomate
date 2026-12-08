/**
 * Lite-Pipeline Contract Test
 *
 * Verifies the data-shape contract between two files that talk to each
 * other through `sys_jobs_llm.result_data` and `book_data.illustration.*`:
 *
 *   Producer:  IllustratedBookLitePipelineOrchestrator
 *              (writes `result_data.characters` + `book_data.illustration.characters[]`)
 *   Consumer:  useIllustrationExport
 *              (reads `result_data?.characters` for auto-resume +
 *               `illustration?.characters?.length` for `isStarted=true`)
 *
 * If either side renames the field, Studio Advanced re-triggers extraction
 * and overwrites Lite's work — the exact bug we hit in QA.
 *
 * This is a lightweight static contract check: less expensive than a full
 * React-hook integration test, and catches the precise rename regression.
 * Companion to `illustrated-book-lite.test.ts` which validates the producer
 * functionally.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

function readSrc(rel: string): string {
  return readFileSync(path.join(REPO_ROOT, rel), 'utf-8');
}

describe('Lite ↔ Studio data-shape contract', () => {
  it('Producer: Lite Pass-1 domainPersistence returns `characters` (not `extractedCharacters`)', () => {
    const src = readSrc('src/lib/services/jobs/orchestrators/IllustratedBookLitePipelineOrchestrator.ts');
    // Pass 1's TResult typedef uses `characters` field name.
    expect(src).toMatch(/type\s+VisualResultData\s*=\s*\{\s*\/\*\*[\s\S]*?\*\/\s*characters:\s*unknown\[\]\s*;?\s*\}/);
    // The legacy field name must NOT appear in the Pass 1 result_data shape.
    expect(src).not.toMatch(/extractedCharacters\s*:\s*characters/);
  });

  it('Producer: Lite writes `book_data.illustration.characters[]` overlay', () => {
    const src = readSrc('src/lib/services/jobs/orchestrators/IllustratedBookLitePipelineOrchestrator.ts');
    expect(src).toMatch(/illustration:\s*\{[\s\S]*?characters:\s*slimOverlay/);
  });

  it('Consumer: useIllustrationExport auto-resume reads `result_data?.characters`', () => {
    const src = readSrc('src/lib/hooks/illustration/useIllustrationExport.ts');
    // Resume lookup queries the visual-extract use case
    expect(src).toMatch(/['"]use_case['"]\s*,\s*['"]illustration-extract-characters['"]/);
    // And reads the `characters` field from result_data
    expect(src).toMatch(/result_data[\s\S]{0,80}\?\.characters/);
  });

  it('Consumer: useIllustrationExport sets isStarted=true on illustration.characters[].length>0', () => {
    const src = readSrc('src/lib/hooks/illustration/useIllustrationExport.ts');
    // The branch that flips isStarted to true based on already-loaded chars
    expect(src).toMatch(/illustration\?\.characters\?\.length/);
    expect(src).toMatch(/setIsStarted\(true\)/);
  });

  it('Consumer: ExportStudio setSimpleMode triggers startIllustrationFlow only when !isStarted', () => {
    // Studio's auto-init guard. If this branch ever loses the !isStarted gate,
    // Lite users would still be re-extracted no matter what.
    const src = readSrc('src/components/shared/ExportStudio/ExportStudioContext.tsx');
    expect(src).toMatch(/!illustrationExport\.isStarted/);
    expect(src).toMatch(/startIllustrationFlow\(\)/);
  });
});
