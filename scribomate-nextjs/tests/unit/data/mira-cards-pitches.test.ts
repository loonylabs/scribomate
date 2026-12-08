/**
 * Mira Cards — Pitches integrity tests.
 *
 * Critical Day-1-UX guard: the starter pack (12 fixed cards from MIRA_CARDS.md
 * §4) MUST allow at least 4 pitches to be playable on day 1, otherwise the
 * Tonight tab shows only locked pitches and the user-feel breaks.
 */

import { describe, it, expect } from 'vitest';
import pitchesData from '@/lib/data/mira-cards/pitches.json';
import cardsData from '@/lib/data/mira-cards/cards.json';
import { pitchesFileSchema } from '@/lib/api/schemas/miraCards.schemas';

// Starter Pack — 12 fixed cards from MIRA_CARDS.md §4 (must stay in sync
// with rpc_mira_grant_starter_pack INSERT statements in the migration).
const STARTER_PACK_FIXED = new Set([
  'hero-mole-mortimer',
  'hero-firefly-pim',
  'hero-dragon-borian',
  'setting-library-under-hill',
  'setting-lantern-workshop',
  'setting-echo-wood',
  'conflict-forgotten-name',
  'conflict-cold-winter-day',
  'conflict-lost-laugh',
  'object-paper-boat',
  'virtue-courage',
]);

describe('Mira Cards — pitches.json pool integrity', () => {
  it('passes Zod schema validation', () => {
    const result = pitchesFileSchema.safeParse(pitchesData);
    if (!result.success) {
      console.error(JSON.stringify(result.error.format(), null, 2));
    }
    expect(result.success).toBe(true);
  });

  it('has no duplicate pitch IDs', () => {
    const ids = pitchesData.pitches.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every requires.{hero,setting,conflict} references a valid card ID', () => {
    const validCardIds = new Set(cardsData.cards.map((c) => c.id));
    for (const pitch of pitchesData.pitches) {
      expect(validCardIds.has(pitch.requires.hero)).toBe(true);
      expect(validCardIds.has(pitch.requires.setting)).toBe(true);
      expect(validCardIds.has(pitch.requires.conflict)).toBe(true);
    }
  });

  it('every requires.hero references a card with archetype hero', () => {
    const heroIds = new Set(
      cardsData.cards.filter((c) => c.archetype === 'hero').map((c) => c.id),
    );
    for (const pitch of pitchesData.pitches) {
      expect(heroIds.has(pitch.requires.hero)).toBe(true);
    }
  });

  it('every requires.setting references a card with archetype setting', () => {
    const settingIds = new Set(
      cardsData.cards.filter((c) => c.archetype === 'setting').map((c) => c.id),
    );
    for (const pitch of pitchesData.pitches) {
      expect(settingIds.has(pitch.requires.setting)).toBe(true);
    }
  });

  it('every requires.conflict references a card with archetype conflict', () => {
    const conflictIds = new Set(
      cardsData.cards.filter((c) => c.archetype === 'conflict').map((c) => c.id),
    );
    for (const pitch of pitchesData.pitches) {
      expect(conflictIds.has(pitch.requires.conflict)).toBe(true);
    }
  });

  it('Day-1-UX guard: at least 4 pitches are playable with the starter pack alone', () => {
    const playable = pitchesData.pitches.filter((p) => {
      return (
        STARTER_PACK_FIXED.has(p.requires.hero) &&
        STARTER_PACK_FIXED.has(p.requires.setting) &&
        STARTER_PACK_FIXED.has(p.requires.conflict)
      );
    });

    expect(playable.length).toBeGreaterThanOrEqual(4);
  });

  it('has both de + en i18n entries for every pitch', () => {
    for (const pitch of pitchesData.pitches) {
      expect(pitch.i18n.de.title).toBeTruthy();
      expect(pitch.i18n.de.blurb).toBeTruthy();
      expect(pitch.i18n.en.title).toBeTruthy();
      expect(pitch.i18n.en.blurb).toBeTruthy();
    }
  });

  it('ageRange.min <= ageRange.max for every pitch', () => {
    for (const pitch of pitchesData.pitches) {
      expect(pitch.ageRange.min).toBeLessThanOrEqual(pitch.ageRange.max);
    }
  });
});
