// @vitest-environment jsdom
/**
 * WorldEditorDetailView Component Tests
 *
 * Tests for the detail view switch container in the World Editor left column.
 *
 * @since World Editor Restructure
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Mock child components
vi.mock('@/components/WorldEditor/details/WorldOverviewSection', () => ({
  WorldOverviewSection: ({ world, worldLore }: any) => (
    <div data-testid="world-overview-section">
      <span>World: {world.name}</span>
      {worldLore && <span>Lore: {worldLore.premise}</span>}
    </div>
  ),
}));

vi.mock('@/components/WorldEditor/details/CharacterDetailsView', () => ({
  CharacterDetailsView: ({ characterId, onBack }: any) => (
    <div data-testid="character-details-view">
      <span>Character: {characterId}</span>
      <button onClick={onBack}>Back</button>
    </div>
  ),
}));

import { WorldEditorDetailView } from '@/components/WorldEditor/details/WorldEditorDetailView';
import type { WorldEditorSelection } from '@/lib/hooks/worldEditor';
import type { World } from '@/types/ScribomateBookData';
import type { WorldLore } from '@/types/world-lore.types';

const mockWorld: World = {
  id: 'world-1',
  name: 'Fantasy World',
  description: 'A magical realm',
};

const mockWorldLore: WorldLore = {
  premise: 'Magic flows through ley lines',
  rules: [],
  places: [],
  facts: [],
};

describe('WorldEditorDetailView', () => {
  const mockOnUpdateWorld = vi.fn();
  const mockOnBackToOverview = vi.fn();

  const defaultProps = {
    world: mockWorld,
    onUpdateWorld: mockOnUpdateWorld,
    worldLore: mockWorldLore,
    isLoadingWorldLore: false,
    onBackToOverview: mockOnBackToOverview,
  };

  it('renders WorldOverviewSection when selection is default', () => {
    const selection: WorldEditorSelection = { type: 'default' };

    render(<WorldEditorDetailView {...defaultProps} selection={selection} />);

    expect(screen.getByTestId('world-overview-section')).toBeDefined();
    expect(screen.getByText('World: Fantasy World')).toBeDefined();
    expect(screen.queryByTestId('character-details-view')).toBeNull();
  });

  it('renders CharacterDetailsView when selection is character', () => {
    const selection: WorldEditorSelection = { type: 'character', characterId: 'char-1' };

    render(<WorldEditorDetailView {...defaultProps} selection={selection} />);

    expect(screen.getByTestId('character-details-view')).toBeDefined();
    expect(screen.getByText('Character: char-1')).toBeDefined();
    expect(screen.queryByTestId('world-overview-section')).toBeNull();
  });

  it('passes world and worldLore to WorldOverviewSection', () => {
    const selection: WorldEditorSelection = { type: 'default' };

    render(<WorldEditorDetailView {...defaultProps} selection={selection} />);

    expect(screen.getByText('World: Fantasy World')).toBeDefined();
    expect(screen.getByText('Lore: Magic flows through ley lines')).toBeDefined();
  });

  it('passes characterId and onBack to CharacterDetailsView', () => {
    const selection: WorldEditorSelection = { type: 'character', characterId: 'char-123' };

    render(<WorldEditorDetailView {...defaultProps} selection={selection} />);

    expect(screen.getByText('Character: char-123')).toBeDefined();

    // Test onBack callback
    const backButton = screen.getByText('Back');
    backButton.click();

    expect(mockOnBackToOverview).toHaveBeenCalled();
  });

  it('handles null worldLore', () => {
    const selection: WorldEditorSelection = { type: 'default' };

    render(
      <WorldEditorDetailView
        {...defaultProps}
        selection={selection}
        worldLore={null}
      />
    );

    expect(screen.getByTestId('world-overview-section')).toBeDefined();
    expect(screen.queryByText(/Lore:/)).toBeNull();
  });
});
