import type { CardRarity } from './loadCards';

export const RARITY_GLOW: Record<CardRarity, string> = {
  common: 'rgba(202,161,74,0.7)',
  magic: 'rgba(168,124,232,0.85)',
  epic: 'rgba(212,141,46,0.85)',
  legendary: 'rgba(245,200,90,0.9)',
};

export function getRarityGlow(rarity: CardRarity): string {
  return RARITY_GLOW[rarity] ?? RARITY_GLOW.common;
}
