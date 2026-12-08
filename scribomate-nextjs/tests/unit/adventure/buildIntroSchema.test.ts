/**
 * buildIntroOutputSchema — guards the build-intro Pass-7 LLM output contract.
 *
 * The intro schema is intentionally tiny (3 LocaleString blocks, no
 * structural references, no markers). These tests verify single-locale
 * acceptance, multi-locale tolerance, and rejection of empty/malformed
 * shapes. If the schema regresses (e.g. to a string instead of a
 * locale-record), these assertions surface it before the LLM-call cost
 * burns.
 */
import { describe, it, expect } from 'vitest';
import { buildIntroOutputSchema } from '@/lib/api/schemas/adventure.schemas';

const validDeOnly = {
  adventureIntro: {
    opening: { de: 'Im Keller riecht es nach altem Papier und kaltem Eisen.' },
    playerStanza: { de: 'Du bist Mira. Du hast Mut, auch wenn er leise ist.' },
    situation: { de: 'Der Tresor wartet seit hundert Jahren. Heute wirst du ihn öffnen.' },
  },
};

const validEnOnly = {
  adventureIntro: {
    opening: { en: 'The cellar smells of old paper and cold iron.' },
    playerStanza: { en: 'You are Mira. You have courage, even when it is quiet.' },
    situation: { en: 'The safe has waited a hundred years. Today you open it.' },
  },
};

describe('buildIntroOutputSchema — locale-record handling', () => {
  it('accepts single-locale (de-only) output', () => {
    const result = buildIntroOutputSchema.safeParse(validDeOnly);
    expect(result.success).toBe(true);
  });

  it('accepts single-locale (en-only) output', () => {
    const result = buildIntroOutputSchema.safeParse(validEnOnly);
    expect(result.success).toBe(true);
  });

  it('accepts dual-locale output', () => {
    const result = buildIntroOutputSchema.safeParse({
      adventureIntro: {
        opening: { de: 'A', en: 'B' },
        playerStanza: { de: 'C', en: 'D' },
        situation: { de: 'E', en: 'F' },
      },
    });
    expect(result.success).toBe(true);
  });
});

describe('buildIntroOutputSchema — rejection paths', () => {
  it('rejects when adventureIntro top-level key is missing', () => {
    const result = buildIntroOutputSchema.safeParse({
      opening: { de: 'A' },
      playerStanza: { de: 'B' },
      situation: { de: 'C' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects when a block is missing (opening)', () => {
    const result = buildIntroOutputSchema.safeParse({
      adventureIntro: {
        playerStanza: { de: 'B' },
        situation: { de: 'C' },
      },
    });
    expect(result.success).toBe(false);
  });

  it('rejects when a block is missing (playerStanza)', () => {
    const result = buildIntroOutputSchema.safeParse({
      adventureIntro: {
        opening: { de: 'A' },
        situation: { de: 'C' },
      },
    });
    expect(result.success).toBe(false);
  });

  it('rejects when a block is missing (situation)', () => {
    const result = buildIntroOutputSchema.safeParse({
      adventureIntro: {
        opening: { de: 'A' },
        playerStanza: { de: 'B' },
      },
    });
    expect(result.success).toBe(false);
  });

  it('rejects when a locale-record has no de/en keys', () => {
    const result = buildIntroOutputSchema.safeParse({
      adventureIntro: {
        opening: {},
        playerStanza: { de: 'B' },
        situation: { de: 'C' },
      },
    });
    expect(result.success).toBe(false);
  });

  it('rejects when a block is a bare string (regression guard for flat-LocaleString refactor)', () => {
    const result = buildIntroOutputSchema.safeParse({
      adventureIntro: {
        opening: 'Plain string instead of locale-record',
        playerStanza: { de: 'B' },
        situation: { de: 'C' },
      },
    });
    expect(result.success).toBe(false);
  });

  it('rejects when adventureIntro is null', () => {
    const result = buildIntroOutputSchema.safeParse({ adventureIntro: null });
    expect(result.success).toBe(false);
  });
});
