/**
 * Every book fixture of the live-LLM adventure suite must pass the adventure age gate
 * (`deriveAdventureMaturity`, used by /api/adventure/prep/initiate). Otherwise the live
 * test dies with 422 'age-gate' before its first model call, and only a paid run shows it.
 * Found 2026-12-08: an invented fixture carried targetAgeGroup "6-8", which is not even a
 * product age group.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { deriveAdventureMaturity } from '@/lib/services/adventure/maturity';

const FIXTURES = path.resolve(__dirname, '../../integration/llm-routes/fixtures');
const bookFixtures = fs.readdirSync(FIXTURES).filter((f) => f.endsWith('-book_data.json'));

describe('live adventure fixtures pass the age gate', () => {
  it('finds book fixtures to check', () => {
    expect(bookFixtures.length).toBeGreaterThan(0);
  });

  it.each(bookFixtures)('%s', (file) => {
    const data = JSON.parse(fs.readFileSync(path.join(FIXTURES, file), 'utf8'));
    const book = data.book ?? data.book_data?.book ?? data;
    expect(
      deriveAdventureMaturity({ bookType: book.bookType, targetAgeGroup: book.targetAgeGroup }),
      `${file}: bookType=${book.bookType} targetAgeGroup=${book.targetAgeGroup}`,
    ).toBeTruthy();
  });
});
