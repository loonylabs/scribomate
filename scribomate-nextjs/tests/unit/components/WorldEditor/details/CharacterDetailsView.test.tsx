// @vitest-environment jsdom
/**
 * CharacterDetailsView Component Tests
 *
 * Tests for the character details view in the World Editor left column.
 *
 * @since World Editor Restructure
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

// Mock dependencies
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string | Record<string, any>, options?: Record<string, any>) => {
      if (typeof fallback === 'string') return fallback;
      if (options?.name) return `Are you sure you want to delete "${options.name}"?`;
      return key;
    },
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
  Button: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} data-testid="button" {...props}>
      {children}
    </button>
  ),
}));

vi.mock('@/components/shared/panels', () => ({
  GenericEntityPanel: ({ title, item, onRemoveItem, onUpdateItem, readOnly }: any) => (
    <div data-testid="character-panel" data-readonly={readOnly}>
      <span>{title || item?.name}</span>
      {onUpdateItem && <button onClick={() => onUpdateItem(item)}>Update</button>}
      {onRemoveItem && <button onClick={onRemoveItem}>Delete</button>}
    </div>
  ),
}));

vi.mock('@/lib/utils', () => ({
  cn: (...args: any[]) => args.filter(Boolean).join(' '),
  getActiveImageUrl: (imageData: any) => imageData?.images?.[imageData?.activeImageIndex ?? 0]?.imageUrl ?? null,
}));

// GDriveImage pulls in AuthContext + useGDriveMedia (network, tokens).
vi.mock('@/components/shared/GDriveImage', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  GDriveImage: ({ src, alt, className }: { src?: string; alt?: string; className?: string }) => (
    <img src={src} alt={alt} className={className} data-testid="gdrive-image-mock" />
  ),
}));

import { CharacterDetailsView } from '@/components/WorldEditor/details/CharacterDetailsView';
import { useWorld } from '@/lib/contexts/WorldContext';

const mockCharacterEntities = [
  {
    id: 'char-1',
    worldId: 'world-1',
    entityType: 'character' as const,
    name: 'Hero',
    description: 'The main hero',
    data: { appearance: 'Tall and brave', strengths: ['courage'] },
    imageData: {
      images: [{ imageUrl: 'https://example.com/hero.jpg', storagePath: '' }],
      activeImageIndex: 0,
    },
  },
];

describe('CharacterDetailsView', () => {
  const mockUpdateEntity = vi.fn();
  const mockDeleteEntity = vi.fn();
  const mockOnBack = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useWorld).mockReturnValue({
      getEntitiesByType: vi.fn(() => mockCharacterEntities),
      updateEntity: mockUpdateEntity,
      deleteEntity: mockDeleteEntity,
    } as never);
  });

  it('renders character header', () => {
    render(<CharacterDetailsView characterId="char-1" onBack={mockOnBack} />);

    // Character name appears in header and panel, use getAllByText
    const heroElements = screen.getAllByText('Hero');
    expect(heroElements.length).toBeGreaterThan(0);
    expect(screen.getByText('The main hero')).toBeDefined();
  });

  it('renders back button', () => {
    render(<CharacterDetailsView characterId="char-1" onBack={mockOnBack} />);

    expect(screen.getByText('Back to Overview')).toBeDefined();
  });

  it('calls onBack when back button is clicked', () => {
    render(<CharacterDetailsView characterId="char-1" onBack={mockOnBack} />);

    const backButton = screen.getByText('Back to Overview');
    fireEvent.click(backButton);

    expect(mockOnBack).toHaveBeenCalled();
  });

  it('renders character image when available', () => {
    render(<CharacterDetailsView characterId="char-1" onBack={mockOnBack} />);

    const img = screen.getByAltText('Hero');
    expect(img).toBeDefined();
    expect(img.getAttribute('src')).toBe('https://example.com/hero.jpg');
  });

  it('renders GenericEntityPanel for character editing', () => {
    render(<CharacterDetailsView characterId="char-1" onBack={mockOnBack} />);

    expect(screen.getByTestId('character-panel')).toBeDefined();
  });

  it('shows not found state when character does not exist', () => {
    vi.mocked(useWorld).mockReturnValue({
      getEntitiesByType: vi.fn(() => []),
      updateEntity: mockUpdateEntity,
      deleteEntity: mockDeleteEntity,
    } as never);

    render(<CharacterDetailsView characterId="nonexistent" onBack={mockOnBack} />);

    expect(screen.getByText('Character not found')).toBeDefined();
    expect(screen.getByText('The character may have been deleted.')).toBeDefined();
  });

  it('calls onBack after character is deleted', async () => {
    mockDeleteEntity.mockResolvedValue(undefined);

    render(<CharacterDetailsView characterId="char-1" onBack={mockOnBack} />);

    const deleteButton = screen.getByText('Delete');
    fireEvent.click(deleteButton);

    await waitFor(() => {
      expect(mockDeleteEntity).toHaveBeenCalledWith('char-1');
      expect(mockOnBack).toHaveBeenCalled();
    });
  });

  it('calls updateEntity when character is updated', async () => {
    mockUpdateEntity.mockResolvedValue(undefined);

    render(<CharacterDetailsView characterId="char-1" onBack={mockOnBack} />);

    const updateButton = screen.getByText('Update');
    fireEvent.click(updateButton);

    await waitFor(() => {
      expect(mockUpdateEntity).toHaveBeenCalled();
    });
  });
});
