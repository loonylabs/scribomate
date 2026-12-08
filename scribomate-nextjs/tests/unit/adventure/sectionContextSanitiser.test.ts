/**
 * filterCharacterItemsFromSection — drift-guard for the items[] pre-filter
 * that strips sentient entities from section contexts before they reach
 * the build-* prompts.
 *
 * Regression background: extract-section-context.usecase routinely
 * classified "Der Pfeifer" (a talking kettle, mentor NPC) as an item
 * in 4 of 5 sections of a talking-kettle book. Build-actions then
 * materialised a phantom `item_kessel_pfeifer` with purpose='critical'
 * colliding with the npcs[pfeifer] entry — triggering "Du hast Der
 * Pfeifer nicht dabei" ("you don't have the whistler with you") at runtime.
 *
 * The filter is the cheapest, deterministic line of defence. Prompt-
 * level disambiguation + skeleton validator collision-rule are the
 * other two layers.
 */
import { describe, it, expect } from 'vitest';
import { filterCharacterItemsFromSection } from '@/lib/services/adventure/promptBlocks';
import type { AdventureSectionContext } from '@/shared/types/adventure.types';

function makeSection(items: AdventureSectionContext['items']): AdventureSectionContext {
  return {
    id: 'sec-test',
    sectionOrder: 0,
    name: 'Test',
    extractedAt: '2026-05-13T00:00:00.000Z',
    sectionHash: 'h-test',
    plotProgression: 'x',
    startMood: 'peaceful',
    endMood: 'peaceful',
    characters: [],
    locations: [],
    items,
    diceMomentSeeds: [],
    knowledgeFacts: [],
    themes: [],
  };
}

describe('filterCharacterItemsFromSection', () => {
  it('keeps items whose names do not collide with known characters', () => {
    const section = makeSection([
      { name: 'Wort-Glas', description: 'Glas.' },
      { name: 'Flickendecke', description: 'Decke.' },
    ]);
    const out = filterCharacterItemsFromSection(section, ['Marit', 'Der Pfeifer']);
    expect(out.items).toHaveLength(2);
  });

  it('drops items whose name exactly matches a known character (case-insensitive)', () => {
    const section = makeSection([
      { name: 'Wort-Glas', description: 'Glas.' },
      { name: 'Der Pfeifer', description: 'Ein Kessel.' },
    ]);
    const out = filterCharacterItemsFromSection(section, ['Der Pfeifer']);
    expect(out.items).toEqual([{ name: 'Wort-Glas', description: 'Glas.' }]);
  });

  it('drops items with parenthetical category hints — "Der Pfeifer (Wasserkessel)"', () => {
    // The recorded regression shape: section 4 produced exactly this name.
    const section = makeSection([
      { name: 'Der Pfeifer (Wasserkessel)', description: 'Ein gewöhnlicher Kessel.' },
    ]);
    const out = filterCharacterItemsFromSection(section, ['Der Pfeifer']);
    expect(out.items).toEqual([]);
  });

  it('matches case-insensitively', () => {
    const section = makeSection([
      { name: 'DER PFEIFER', description: 'Kessel.' },
      { name: 'der sturm', description: 'Wind.' },
    ]);
    const out = filterCharacterItemsFromSection(section, ['Der Pfeifer', 'Der Sturm']);
    expect(out.items).toEqual([]);
  });

  it('also strips items duplicating characters listed inside the section itself', () => {
    // No external character names passed — filter must still drop items
    // that mirror characters mentioned in this same section block.
    const section: AdventureSectionContext = {
      ...makeSection([{ name: 'Der Pfeifer (Wasserkessel)', description: 'Ein Kessel.' }]),
      characters: [
        { name: 'Der Pfeifer', role: 'Mentor', voiceSamples: [] },
      ],
    };
    const out = filterCharacterItemsFromSection(section, []);
    expect(out.items).toEqual([]);
  });

  it('returns the same ctx instance when no items are filtered (cheap no-op)', () => {
    const section = makeSection([{ name: 'Unique Item' }]);
    const out = filterCharacterItemsFromSection(section, ['Marit', 'Pawel']);
    expect(out).toBe(section);
  });

  it('returns a new ctx instance with cleaned items when filtering applied', () => {
    const section = makeSection([
      { name: 'Wort-Glas' },
      { name: 'Marit' },
    ]);
    const out = filterCharacterItemsFromSection(section, ['Marit']);
    expect(out).not.toBe(section);
    expect(out.items).toEqual([{ name: 'Wort-Glas' }]);
    // Original is not mutated
    expect(section.items).toHaveLength(2);
  });
});
