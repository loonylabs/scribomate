// @vitest-environment jsdom
/**
 * CharacterList Component Tests
 *
 * Tests character list rendering, add, edit, delete functionality.
 *
 * @since BS03 - World Editor Page
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

// Mock dependencies
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback || key,
  }),
}));

vi.mock('@/lib/contexts/WorldContext', () => ({
  useWorld: vi.fn(),
}));

vi.mock('@/lib/contexts/ConfirmDialogContext', () => ({
  useConfirmDialog: vi.fn(() => ({
    showConfirm: vi.fn((_, callback) => callback(true)),
  })),
}));

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
  }),
}));

vi.mock('@/components/design-system', () => ({
  Button: ({ children, onClick, disabled, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} data-variant={props.variant}>
      {children}
    </button>
  ),
}));

// Mock GenericEntityPanel to avoid dependency on ScribomateBookStorageContext
vi.mock('@/components/shared/panels', () => ({
  GenericEntityPanel: ({ title, item, onRemoveItem, onUpdateItem, readOnly }: any) => (
    <div data-testid="character-panel" data-readonly={readOnly}>
      <span>{title || item?.name}</span>
      {onUpdateItem && <button onClick={() => onUpdateItem(item)}>Edit</button>}
      {onRemoveItem && <button onClick={onRemoveItem}>Delete</button>}
    </div>
  ),
}));

import { CharacterList } from '@/components/WorldEditor/CharacterList';
import { useWorld } from '@/lib/contexts/WorldContext';

const mockCharacters = [
  {
    id: 'char-1',
    worldId: 'world-1',
    entityType: 'character' as const,
    name: 'Hero',
    description: 'The main hero',
    data: {},
    tags: ['protagonist'],
  },
  {
    id: 'char-2',
    worldId: 'world-1',
    entityType: 'character' as const,
    name: 'Villain',
    description: 'The antagonist',
    data: {},
    tags: [],
  },
];

describe('CharacterList', () => {
  const mockCreateEntity = vi.fn();
  const mockUpdateEntity = vi.fn();
  const mockDeleteEntity = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useWorld).mockReturnValue({
      entities: mockCharacters,
      isLoadingEntities: false,
      getEntitiesByType: vi.fn((type) =>
        mockCharacters.filter((c) => c.entityType === type)
      ),
      createEntity: mockCreateEntity,
      updateEntity: mockUpdateEntity,
      deleteEntity: mockDeleteEntity,
    } as never);
  });

  it('renders character list with count', () => {
    render(<CharacterList worldId="world-1" />);

    expect(screen.getByText('Characters')).toBeDefined();
    expect(screen.getByText('(2)')).toBeDefined();
    expect(screen.getByText('Hero')).toBeDefined();
    expect(screen.getByText('Villain')).toBeDefined();
  });

  it('shows empty state when no characters', () => {
    vi.mocked(useWorld).mockReturnValue({
      entities: [],
      isLoadingEntities: false,
      getEntitiesByType: vi.fn(() => []),
      createEntity: mockCreateEntity,
      updateEntity: mockUpdateEntity,
      deleteEntity: mockDeleteEntity,
    } as never);

    render(<CharacterList worldId="world-1" />);

    expect(screen.getByText('No characters yet. Add your first character to get started.')).toBeDefined();
  });

  it('shows loading state', () => {
    vi.mocked(useWorld).mockReturnValue({
      entities: [],
      isLoadingEntities: true,
      getEntitiesByType: vi.fn(() => []),
      createEntity: mockCreateEntity,
      updateEntity: mockUpdateEntity,
      deleteEntity: mockDeleteEntity,
    } as never);

    render(<CharacterList worldId="world-1" />);

    expect(screen.getByText('Loading characters...')).toBeDefined();
  });

  it('calls createEntity when Add button is clicked', async () => {
    mockCreateEntity.mockResolvedValue({ id: 'new-char', name: 'New Character' });

    render(<CharacterList worldId="world-1" />);

    const addButton = screen.getByText('Add');
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(mockCreateEntity).toHaveBeenCalledWith('world-1', 'character', 'New Character');
    });
  });
});
