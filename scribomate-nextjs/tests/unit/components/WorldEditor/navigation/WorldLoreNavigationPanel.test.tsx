// @vitest-environment jsdom
/**
 * WorldLoreNavigationPanel Component Tests
 *
 * Tests for the world lore navigation panel in the World Editor sidepanel.
 *
 * @since World Editor Restructure
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

// Mock dependencies
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback || key,
  }),
}));

vi.mock('@/lib/utils', () => ({
  cn: (...args: any[]) => args.filter(Boolean).join(' '),
}));

import { WorldLoreNavigationPanel } from '@/components/WorldEditor/navigation/WorldLoreNavigationPanel';
import type { WorldLore } from '@/types/world-lore.types';

const mockWorldLore: WorldLore = {
  premise: 'A world where magic flows through ancient ley lines.',
  rules: [
    { id: 'rule-1', rule: 'Magic requires focus', category: 'magic', immutable: false },
    { id: 'rule-2', rule: 'No teleportation', category: 'physics', immutable: true },
  ],
  places: [
    { id: 'place-1', name: 'Crystal Tower', description: 'Ancient magical tower' },
  ],
  namingConventions: {
    characters: 'Nordic-inspired names',
    places: 'Compound words',
  },
  facts: [
    {
      id: 'fact-1',
      fact: 'The king has three daughters',
      category: 'relationship',
      source: { episodeNumber: 1, sectionTitle: 'Chapter 1' },
    },
    {
      id: 'fact-2',
      fact: 'Dragons went extinct 1000 years ago',
      category: 'event',
      source: { episodeNumber: 1 },
    },
  ],
};

describe('WorldLoreNavigationPanel', () => {
  const defaultProps = {
    worldLore: mockWorldLore,
    isLoading: false,
    isExpanded: true,
    onToggle: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders panel header', () => {
    render(<WorldLoreNavigationPanel {...defaultProps} />);

    expect(screen.getByText('World Lore')).toBeDefined();
  });

  it('shows item count when lore exists', () => {
    render(<WorldLoreNavigationPanel {...defaultProps} />);

    // Total: 2 rules + 1 place + 2 facts = 5
    expect(screen.getByText('(5)')).toBeDefined();
  });

  it('shows premise preview when expanded', () => {
    render(<WorldLoreNavigationPanel {...defaultProps} />);

    expect(screen.getByText(/A world where magic flows/)).toBeDefined();
  });

  it('shows stats row with counts', () => {
    render(<WorldLoreNavigationPanel {...defaultProps} />);

    expect(screen.getByText('2 Rules')).toBeDefined();
    expect(screen.getByText('1 Places')).toBeDefined();
    expect(screen.getByText('2 Facts')).toBeDefined();
  });

  it('does not show content when collapsed', () => {
    render(<WorldLoreNavigationPanel {...defaultProps} isExpanded={false} />);

    expect(screen.queryByText(/A world where magic flows/)).toBeNull();
    expect(screen.queryByText('2 Rules')).toBeNull();
  });

  it('calls onToggle when header is clicked', () => {
    const onToggle = vi.fn();
    render(<WorldLoreNavigationPanel {...defaultProps} onToggle={onToggle} />);

    const header = screen.getByRole('button');
    fireEvent.click(header);

    expect(onToggle).toHaveBeenCalled();
  });

  it('shows loading state', () => {
    render(<WorldLoreNavigationPanel {...defaultProps} worldLore={null} isLoading={true} />);

    expect(screen.getByText('Loading lore...')).toBeDefined();
  });

  it('shows empty state when no lore', () => {
    render(<WorldLoreNavigationPanel {...defaultProps} worldLore={null} />);

    expect(screen.getByText('No World Lore yet')).toBeDefined();
    expect(screen.getByText('Created in Book Creator')).toBeDefined();
  });

  it('shows empty state when lore is empty', () => {
    const emptyLore: WorldLore = {
      premise: '',
      rules: [],
      places: [],
      facts: [],
    };
    render(<WorldLoreNavigationPanel {...defaultProps} worldLore={emptyLore} />);

    expect(screen.getByText('No World Lore yet')).toBeDefined();
  });

  it('truncates long premise', () => {
    const longPremiseLore: WorldLore = {
      ...mockWorldLore,
      premise: 'A'.repeat(100),
    };
    render(<WorldLoreNavigationPanel {...defaultProps} worldLore={longPremiseLore} />);

    // Should be truncated to 80 chars with "..."
    const premiseText = screen.getByText(/A{77}\.\.\./);
    expect(premiseText).toBeDefined();
  });
});
