/**
 * Regression guard: `targetAgeGroup` single-source-of-truth consolidation
 *
 * Before this refactor, `targetAgeGroup` was held twice:
 *   - `sess_whiteboard.session_data.context.targetAgeGroup` (Whiteboard flow)
 *   - `cnt_books.book_data.book.targetAgeGroup` (Story-Spark + all readers)
 *
 * Consequence: adventure eligibility, SEO routes and thumbnail export saw an
 * empty `book_data.book.targetAgeGroup` on Whiteboard books. The adventure
 * banner "Spielen empfohlen ab 8 Jahren" ("recommended to play from age 8")
 * appeared on all Whiteboard books, regardless of the age group actually chosen.
 *
 * This file uses source-file lints to make sure the refactor is not
 * accidentally reverted:
 *   1. The pipeline orchestrator reads from `bookMeta.targetAgeGroup` (DB),
 *      not from `options.targetAgeGroup` (request body).
 *   2. `bookPipelineRequestSchema` NO LONGER contains `targetAgeGroup`.
 *   3. `WhiteboardSessionState` NO LONGER contains `targetAgeGroup`.
 *   4. The Strategy-Selection page writes to `book.targetAgeGroup` via
 *      `updateData` (analogous to Story-Spark's `sparkSeedDispatch`).
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf-8');

describe('targetAgeGroup consolidation — single source of truth on book_data.book', () => {
  it('WhiteboardAgentPipelineOrchestrator reads targetAgeGroup from bookMeta (DB), not options', () => {
    const content = read('src/lib/services/jobs/orchestrators/WhiteboardAgentPipelineOrchestrator.ts');

    expect(
      content,
      'Orchestrator must read targetAgeGroup from bookMeta (already loaded from cnt_books)',
    ).toMatch(/targetAgeGroup:\s*bookMeta\.targetAgeGroup/);

    expect(
      content,
      'Orchestrator must NOT read targetAgeGroup from request options anymore',
    ).not.toMatch(/targetAgeGroup:\s*options\.targetAgeGroup/);
  });

  it('bookPipelineRequestSchema does NOT accept targetAgeGroup as a pipeline option', () => {
    const content = read('src/lib/api/schemas/agent.schemas.ts');

    expect(
      content,
      'agent.schemas.ts must not declare targetAgeGroup — the value comes from book_data.book',
    ).not.toMatch(/targetAgeGroup:\s*z\.enum/);
  });

  it('WhiteboardSessionState does NOT carry targetAgeGroup anymore', () => {
    const content = read('src/shared/types/whiteboard.types.ts');

    expect(
      content,
      'WhiteboardSessionState must not declare a targetAgeGroup field — the value lives on book_data.book',
    ).not.toMatch(/targetAgeGroup\?:/);
  });

  it('WhiteboardSessionRepository does NOT read/write targetAgeGroup on session context', () => {
    const content = read('src/repositories/whiteboard-session.repository.ts');

    expect(
      content,
      'Repository must not inject/extract targetAgeGroup into/from session_data.context',
    ).not.toMatch(/targetAgeGroup/);
  });

  it('Strategy-Selection page writes targetAgeGroup to book_data.book via updateData', () => {
    const content = read('src/app/(app)/whiteboard/strategy-selection/page.tsx');

    expect(
      content,
      'Strategy-Selection page must persist age-group via ScribomateBookStorageContext.updateData',
    ).toMatch(/updateData/);

    expect(
      content,
      'Strategy-Selection page must write the targetAgeGroup field into book',
    ).toMatch(/targetAgeGroup:\s*group/);

    expect(
      content,
      'Strategy-Selection page must read selected age from bookData.book, not from session',
    ).toMatch(/bookData\?\.book\?\.targetAgeGroup/);
  });

  it('useWhiteboardConversation reads targetAgeGroup from bookData.book, not from session', () => {
    const content = read('src/lib/hooks/useWhiteboardConversation.ts');

    expect(
      content,
      'adaptive-message body must source targetAgeGroup from bookData.book (single source of truth)',
    ).toMatch(/targetAgeGroup:\s*bookData\?\.book\?\.targetAgeGroup/);

    expect(
      content,
      'session?.targetAgeGroup is the legacy read path and must be gone',
    ).not.toMatch(/session\?\.targetAgeGroup/);
  });
});
