/**
 * Tests for buildMergedOverrides — the schema-split deep-merge logic
 * inside PATCH /api/books/[bookId]/characters/[entityId]/book-override.
 *
 * Bohren-Tests: reproduce the sub-object race-bug scenarios. The original
 * shallow-merge would have wiped persona.traits when speakingStyle was
 * edited (or vice-versa) because the patch's `{ persona: {...} }` would
 * replace the whole stored persona object. These tests assert deep-merge
 * preserves sub-object siblings.
 */

import { describe, it, expect } from 'vitest';
import { buildMergedOverrides } from '@/app/api/books/[bookId]/characters/[entityId]/book-override/buildMergedOverrides';

describe('buildMergedOverrides — Identity-flat shallow merge', () => {
  it('writes new identity-flat key', () => {
    const merged = buildMergedOverrides({}, { age: '20' });
    expect(merged).toEqual({ age: '20' });
  });

  it('overwrites existing identity-flat key', () => {
    const merged = buildMergedOverrides({ age: '30' }, { age: '20' });
    expect(merged).toEqual({ age: '20' });
  });

  it('preserves untouched identity-flat keys', () => {
    const merged = buildMergedOverrides(
      { age: '30', species: 'Maus' },
      { age: '20' },
    );
    expect(merged).toEqual({ age: '20', species: 'Maus' });
  });

  it('clear-sentinel null deletes identity-flat key', () => {
    const merged = buildMergedOverrides({ age: '20' }, { age: null });
    expect(merged).not.toHaveProperty('age');
  });

  it('clear-sentinel empty string deletes identity-flat key', () => {
    const merged = buildMergedOverrides({ age: '20' }, { age: '' });
    expect(merged).not.toHaveProperty('age');
  });

  it('clear-sentinel "   " (whitespace only) deletes identity-flat key', () => {
    const merged = buildMergedOverrides({ age: '20' }, { age: '   ' });
    expect(merged).not.toHaveProperty('age');
  });
});

describe('buildMergedOverrides — Persona sub-object deep-merge (REGRESSION GUARD)', () => {
  // The whole point of this file: the old shallow-merge would replace
  // overrides.persona entirely when the patch said { persona: { traits: [...] } },
  // wiping the speakingStyle override. Schema-split sub-object deep-merge
  // is what keeps both edits alive.

  it('REGRESSION GUARD: editing traits does NOT delete pre-existing speakingStyle', () => {
    const existing = {
      persona: {
        traits: ['old-trait'],
        speakingStyle: 'lebhaft, spitzbübisch',
      },
    };
    const patch = { persona: { traits: ['new-trait'] } };
    const merged = buildMergedOverrides(existing, patch);
    expect(merged.persona).toEqual({
      traits: ['new-trait'],
      speakingStyle: 'lebhaft, spitzbübisch',
    });
  });

  it('REGRESSION GUARD: editing speakingStyle does NOT delete pre-existing traits', () => {
    const existing = {
      persona: {
        traits: ['gerissen', 'mutig'],
        speakingStyle: 'old-style',
      },
    };
    const patch = { persona: { speakingStyle: 'new-style' } };
    const merged = buildMergedOverrides(existing, patch);
    expect(merged.persona).toEqual({
      traits: ['gerissen', 'mutig'],
      speakingStyle: 'new-style',
    });
  });

  it('two consecutive edits in persona keep both values', () => {
    let merged = buildMergedOverrides({}, { persona: { traits: ['A'] } });
    merged = buildMergedOverrides(merged, { persona: { speakingStyle: 'B' } });
    expect(merged.persona).toEqual({ traits: ['A'], speakingStyle: 'B' });
  });

  it('clear-sentinel null in persona deletes only that sub-key', () => {
    const existing = {
      persona: {
        traits: ['A'],
        speakingStyle: 'B',
      },
    };
    const merged = buildMergedOverrides(existing, { persona: { traits: null } });
    expect(merged.persona).toEqual({ speakingStyle: 'B' });
  });

  it('clearing the only persona sub-key drops the whole persona block', () => {
    const existing = { persona: { traits: ['A'] } };
    const merged = buildMergedOverrides(existing, { persona: { traits: null } });
    expect(merged).not.toHaveProperty('persona');
  });

  it('clearing the only persona sub-key with empty array drops the whole persona block', () => {
    const existing = { persona: { traits: ['A'] } };
    const merged = buildMergedOverrides(existing, { persona: { traits: [] } });
    expect(merged).not.toHaveProperty('persona');
  });

  it('persona: null at root drops the whole persona block', () => {
    const existing = { persona: { traits: ['A'], speakingStyle: 'B' } };
    const merged = buildMergedOverrides(existing, { persona: null });
    expect(merged).not.toHaveProperty('persona');
  });
});

describe('buildMergedOverrides — Visual sub-object deep-merge', () => {
  it('editing appearance does NOT delete pre-existing clothing', () => {
    const existing = {
      visual: {
        appearance: 'old',
        clothing: 'preserved',
      },
    };
    const merged = buildMergedOverrides(existing, { visual: { appearance: 'new' } });
    expect(merged.visual).toEqual({ appearance: 'new', clothing: 'preserved' });
  });

  it('clearing the only visual sub-key drops the whole visual block', () => {
    const existing = { visual: { appearance: 'A' } };
    const merged = buildMergedOverrides(existing, { visual: { appearance: null } });
    expect(merged).not.toHaveProperty('visual');
  });
});

describe('buildMergedOverrides — Cross-domain isolation', () => {
  it('persona edit does NOT touch visual', () => {
    const existing = {
      persona: { traits: ['A'] },
      visual: { appearance: 'V', clothing: 'C' },
    };
    const merged = buildMergedOverrides(existing, { persona: { traits: ['B'] } });
    expect(merged.visual).toEqual({ appearance: 'V', clothing: 'C' });
    expect(merged.persona).toEqual({ traits: ['B'] });
  });

  it('visual edit does NOT touch persona', () => {
    const existing = {
      persona: { traits: ['T'], speakingStyle: 'S' },
      visual: { appearance: 'old' },
    };
    const merged = buildMergedOverrides(existing, { visual: { appearance: 'new' } });
    expect(merged.persona).toEqual({ traits: ['T'], speakingStyle: 'S' });
    expect(merged.visual).toEqual({ appearance: 'new' });
  });

  it('mixed identity + persona + visual patch in one call works coherently', () => {
    const existing = {
      age: '30',
      persona: { traits: ['old-trait'], speakingStyle: 'old-style' },
      visual: { appearance: 'old-app', clothing: 'old-clothes' },
    };
    const patch = {
      age: '20',
      persona: { traits: ['new-trait'] },
      visual: { appearance: 'new-app' },
    };
    const merged = buildMergedOverrides(existing, patch);
    expect(merged).toEqual({
      age: '20',
      persona: { traits: ['new-trait'], speakingStyle: 'old-style' },
      visual: { appearance: 'new-app', clothing: 'old-clothes' },
    });
  });
});

describe('buildMergedOverrides — Edge cases', () => {
  it('empty existing + empty patch = empty result', () => {
    expect(buildMergedOverrides({}, {})).toEqual({});
  });

  it('passthrough fields outside the schema-known keys are preserved', () => {
    const existing = { _legacy: 'preserved', age: '20' };
    const merged = buildMergedOverrides(existing, { age: '30' });
    expect(merged).toEqual({ _legacy: 'preserved', age: '30' });
  });

  it('non-object value at persona key (defensive) is left alone in merge then dropped if null', () => {
    // Extreme edge: patch tries to set persona to a string. The branch
    // requires v && typeof === 'object' to deep-merge; otherwise null
    // drops, anything else falls through (caller schema validation should
    // catch this before we get here).
    const merged = buildMergedOverrides({ persona: { traits: ['A'] } }, { persona: null });
    expect(merged).not.toHaveProperty('persona');
  });
});
