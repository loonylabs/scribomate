// @vitest-environment jsdom
/**
 * WorldLoreSection Component Tests
 *
 * Tests for the world lore display section in the World Editor left column.
 *
 * @since World Editor Restructure
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Mock dependencies
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string | Record<string, any>, options?: Record<string, any>) => {
      // Handle interpolation for factSource
      if (key === 'worldEditor.factSource' && options?.episode) {
        return `Ep. ${options.episode}`;
      }
      if (key === 'worldEditor.moreFacts' && options?.count) {
        return `+${options.count} more facts`;
      }
      return typeof fallback === 'string' ? fallback : key;
    },
  }),
}));

vi.mock('@/lib/utils', () => ({
  cn: (...args: any[]) => args.filter(Boolean).join(' '),
}));

import { WorldLoreSection } from '@/components/WorldEditor/details/WorldLoreSection';
import type { WorldLore } from '@/types/world-lore.types';

const mockWorldLore: WorldLore = {
  premise: 'A world where magic flows through ancient ley lines.',
  rules: [
    { id: 'rule-1', rule: 'Magic requires physical contact', category: 'magic', immutable: false },
    { id: 'rule-2', rule: 'No teleportation allowed', category: 'physics', immutable: true },
  ],
  places: [
    { id: 'place-1', name: 'Crystal Tower', description: 'Ancient magical tower of power' },
    { id: 'place-2', name: 'Shadow Vale', description: 'Dark forest realm' },
  ],
  namingConventions: {
    characters: 'Nordic-inspired names',
    places: 'Compound words ending in -heim',
  },
  facts: [
    {
      id: 'fact-1',
      fact: 'The king has three daughters',
      category: 'relationship',
      source: { episodeNumber: 1, sectionTitle: 'Chapter 1' },
    },
  ],
};

describe('WorldLoreSection', () => {
  it('renders loading state', () => {
    render(<WorldLoreSection worldLore={null} isLoading={true} />);

    expect(screen.getByText('Loading world lore...')).toBeDefined();
  });

  it('renders empty state when no lore', () => {
    render(<WorldLoreSection worldLore={null} isLoading={false} />);

    expect(screen.getByText('No World Lore yet')).toBeDefined();
    expect(screen.getByText(/World Lore is created in Book Creator/)).toBeDefined();
  });

  it('renders empty state when lore is empty', () => {
    const emptyLore: WorldLore = {
      premise: '',
      rules: [],
      places: [],
      facts: [],
    };
    render(<WorldLoreSection worldLore={emptyLore} isLoading={false} />);

    expect(screen.getByText('No World Lore yet')).toBeDefined();
  });

  it('renders section header', () => {
    render(<WorldLoreSection worldLore={mockWorldLore} />);

    expect(screen.getByText('World Lore')).toBeDefined();
  });

  it('renders premise', () => {
    render(<WorldLoreSection worldLore={mockWorldLore} />);

    expect(screen.getByText(/A world where magic flows through ancient ley lines/)).toBeDefined();
  });

  it('renders rules with category badges', () => {
    render(<WorldLoreSection worldLore={mockWorldLore} />);

    expect(screen.getByText('Magic requires physical contact')).toBeDefined();
    expect(screen.getByText('No teleportation allowed')).toBeDefined();
    expect(screen.getByText('magic')).toBeDefined();
    expect(screen.getByText('physics')).toBeDefined();
  });

  it('renders immutable badge for core rules', () => {
    render(<WorldLoreSection worldLore={mockWorldLore} />);

    expect(screen.getByText('Core')).toBeDefined();
  });

  it('renders rules count', () => {
    render(<WorldLoreSection worldLore={mockWorldLore} />);

    // (2) appears for both rules and places count, use getAllByText
    const countElements = screen.getAllByText('(2)');
    expect(countElements.length).toBeGreaterThan(0);
  });

  it('renders places', () => {
    render(<WorldLoreSection worldLore={mockWorldLore} />);

    expect(screen.getByText('Crystal Tower')).toBeDefined();
    expect(screen.getByText('Ancient magical tower of power')).toBeDefined();
    expect(screen.getByText('Shadow Vale')).toBeDefined();
    expect(screen.getByText('Dark forest realm')).toBeDefined();
  });

  it('renders naming conventions', () => {
    render(<WorldLoreSection worldLore={mockWorldLore} />);

    expect(screen.getByText('Nordic-inspired names')).toBeDefined();
    expect(screen.getByText('Compound words ending in -heim')).toBeDefined();
  });

  it('renders facts with source info', () => {
    render(<WorldLoreSection worldLore={mockWorldLore} />);

    expect(screen.getByText('The king has three daughters')).toBeDefined();
    expect(screen.getByText('relationship')).toBeDefined();
    expect(screen.getByText(/Ep\. 1/)).toBeDefined();
  });

  it('shows more facts indicator when over 10 facts', () => {
    const manyFactsLore: WorldLore = {
      ...mockWorldLore,
      facts: Array.from({ length: 15 }, (_, i) => ({
        id: `fact-${i}`,
        fact: `Fact ${i}`,
        category: 'detail' as const,
        source: { episodeNumber: 1 },
      })),
    };
    render(<WorldLoreSection worldLore={manyFactsLore} />);

    expect(screen.getByText('+5 more facts')).toBeDefined();
  });

  it('does not render naming conventions if not set', () => {
    const loreWithoutNaming: WorldLore = {
      ...mockWorldLore,
      namingConventions: undefined,
    };
    render(<WorldLoreSection worldLore={loreWithoutNaming} />);

    expect(screen.queryByText('Naming Conventions')).toBeNull();
  });
});
