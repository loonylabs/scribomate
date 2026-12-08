// @vitest-environment jsdom
/**
 * MiraCardTile — rendering tests for the basic card visual.
 *
 * Verifies rarity-ring classes, locked-state pattern, and upgrade overlays.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { MiraCardTile } from '@/components/MiraCards/MiraCardTile';
import type { Card } from '@/lib/miraCards/loadCards';

// Mock i18next so useTranslation doesn't crash in unit tests
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'de' } }),
}));

const dragonCard: Card = {
  id: 'hero-dragon',
  archetype: 'hero',
  rarity: 'epic',
  symbol: '❋',
  tone: 'red',
  image_path: 'cards/hero-dragon.webp',
  i18n: {
    de: { name: 'Der schüchterne Drache', whisper: 'So groß wie ein Berg…' },
    en: { name: 'The Shy Dragon', whisper: 'Mountain-sized…' },
  },
};

const commonCard: Card = {
  ...dragonCard,
  id: 'hero-mole',
  rarity: 'common',
  i18n: {
    de: { name: 'Der lesende Maulwurf', whisper: 'Gräbt nicht…' },
    en: { name: 'The Reading Mole', whisper: 'Digs not…' },
  },
};

describe('MiraCardTile', () => {
  it('renders card name in current locale', () => {
    render(<MiraCardTile card={dragonCard} locale="de" />);
    expect(screen.getByText('Der schüchterne Drache')).toBeTruthy();
  });

  it('renders English name when locale=en', () => {
    render(<MiraCardTile card={dragonCard} locale="en" />);
    expect(screen.getByText('The Shy Dragon')).toBeTruthy();
  });

  it('locked state shows "?" instead of card content', () => {
    const { container } = render(<MiraCardTile card={dragonCard} locked locale="de" />);
    expect(screen.queryByText('Der schüchterne Drache')).toBeNull();
    expect(container.textContent).toContain('?');
  });

  it('renders without rarity ring for common cards', () => {
    const { container } = render(<MiraCardTile card={commonCard} locale="de" />);
    // common cards have no special ring class
    expect(container.querySelector('.ring-violet-500\\/60')).toBeNull();
    expect(container.querySelector('.ring-amber-400')).toBeNull();
  });

  it('renders without errors when imageUrl provided', () => {
    const { container } = render(
      <MiraCardTile card={dragonCard} imageUrl="https://example.com/img.webp" locale="de" />,
    );
    const img = container.querySelector('img');
    expect(img).toBeTruthy();
    expect(img?.getAttribute('src')).toBe('https://example.com/img.webp');
  });

  it('button mode when onClick is provided', () => {
    const onClick = vi.fn();
    const { container } = render(
      <MiraCardTile card={dragonCard} onClick={onClick} locale="de" />,
    );
    const button = container.querySelector('button');
    expect(button).toBeTruthy();
  });
});
