/**
 * Mind Meld — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/mind-meld/engine';
import type { LocaleString } from '@/shared/types/adventure.types';

const ls = (s: string): LocaleString => ({ de: s, en: s });

const sampleConfig = {
  difficulty: 'easy' as const,
  prompt: ls('prompt'),
  hints: [ls('h1'), ls('h2'), ls('h3')] as [LocaleString, LocaleString, LocaleString],
  candidates: [ls('a'), ls('b'), ls('c'), ls('d')] as [LocaleString, LocaleString, LocaleString, LocaleString],
  correctIndex: 1 as const,
};

describe('Mind Meld — engine', () => {
  it('start reveals first hint', () => {
    const s = reduce(createInitialState(), { type: 'start', config: sampleConfig });
    expect(s.phase).toBe('hint');
    expect(s.hintsRevealed).toBe(1);
  });

  it('revealNextHint advances up to 3', () => {
    let s = reduce(createInitialState(), { type: 'start', config: sampleConfig });
    s = reduce(s, { type: 'revealNextHint' });
    expect(s.hintsRevealed).toBe(2);
    s = reduce(s, { type: 'revealNextHint' });
    expect(s.hintsRevealed).toBe(3);
    s = reduce(s, { type: 'revealNextHint' });
    expect(s.hintsRevealed).toBe(3); // capped
  });

  it('correct guess after 1 hint → success', () => {
    let s = reduce(createInitialState(), { type: 'start', config: sampleConfig });
    s = reduce(s, { type: 'guess', index: 1 });
    expect(s.result?.outcome).toBe('success');
  });

  it('correct guess after 3 hints → partial', () => {
    let s = reduce(createInitialState(), { type: 'start', config: sampleConfig });
    s = reduce(s, { type: 'revealNextHint' });
    s = reduce(s, { type: 'revealNextHint' });
    s = reduce(s, { type: 'guess', index: 1 });
    expect(s.result?.outcome).toBe('partial');
  });

  it('wrong guess → fail', () => {
    let s = reduce(createInitialState(), { type: 'start', config: sampleConfig });
    s = reduce(s, { type: 'guess', index: 0 });
    expect(s.result?.outcome).toBe('fail');
  });
});
