import { describe, it, expect } from 'vitest';
import enWhiteboard from '../../../public/locales/en/whiteboard.json';
import deWhiteboard from '../../../public/locales/de/whiteboard.json';

/**
 * The phase0 "dialogue" strategy card names an iterative conversation with the
 * AI, not a UI modal. Correct English is "Dialogue" (the EN file previously
 * carried over the German spelling "Dialog"). German stays "Dialog".
 */
describe('whiteboard phase0 dialogue label', () => {
  it('English card title reads "Dialogue"', () => {
    expect(enWhiteboard.whiteboard.phase0.dialog.title).toBe('Dialogue');
  });

  it('German card title stays "Dialog"', () => {
    expect(deWhiteboard.whiteboard.phase0.dialog.title).toBe('Dialog');
  });
});
