/**
 * Mira Cards — loadCards helper tests.
 */

import { describe, it, expect } from 'vitest';
import {
  getAllCards,
  getCardById,
  getCardsByArchetype,
  getCardsByRarity,
  getOwnedCards,
  getLockedCards,
} from '@/lib/miraCards/loadCards';

describe('loadCards', () => {
  it('getAllCards returns 65 cards', () => {
    expect(getAllCards()).toHaveLength(65);
  });

  it('getCardById returns the card for a valid ID', () => {
    const card = getCardById('hero-dragon-borian');
    expect(card).not.toBeNull();
    expect(card?.id).toBe('hero-dragon-borian');
    expect(card?.archetype).toBe('hero');
    expect(card?.rarity).toBe('epic');
  });

  it('getCardById returns null for an unknown ID', () => {
    expect(getCardById('not-a-card')).toBeNull();
    expect(getCardById('wildcard')).toBeNull(); // removed
  });

  it('getCardsByArchetype returns the right counts', () => {
    expect(getCardsByArchetype('hero')).toHaveLength(19);
    expect(getCardsByArchetype('setting')).toHaveLength(12);
    expect(getCardsByArchetype('conflict')).toHaveLength(12);
    expect(getCardsByArchetype('object')).toHaveLength(14);
    expect(getCardsByArchetype('virtue')).toHaveLength(8);
  });

  it('getCardsByRarity returns the right counts', () => {
    expect(getCardsByRarity('legendary')).toHaveLength(5);
    expect(getCardsByRarity('epic')).toHaveLength(9);
    expect(getCardsByRarity('magic')).toHaveLength(21);
    expect(getCardsByRarity('common')).toHaveLength(30);
  });

  it('getOwnedCards filters by ownedIds', () => {
    const owned = getOwnedCards(['hero-dragon-borian', 'hero-mole-mortimer', 'nonexistent']);
    expect(owned).toHaveLength(2);
    expect(owned.map((c) => c.id).sort()).toEqual(['hero-dragon-borian', 'hero-mole-mortimer']);
  });

  it('getLockedCards returns cards NOT in ownedIds', () => {
    const locked = getLockedCards(['hero-dragon-borian']);
    expect(locked).toHaveLength(64);
    expect(locked.find((c) => c.id === 'hero-dragon-borian')).toBeUndefined();
  });
});
