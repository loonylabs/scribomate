// @vitest-environment jsdom
/**
 * CharactersNavigationPanel Component Tests
 *
 * Tests for the characters navigation panel in the World Editor sidepanel.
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

vi.mock('@/components/design-system', () => ({
  Button: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} data-testid="button" {...props}>
      {children}
    </button>
  ),
}));

vi.mock('@/lib/utils', () => ({
  cn: (...args: any[]) => args.filter(Boolean).join(' '),
  getActiveImageUrl: (imageData: any) => imageData?.images?.[imageData?.activeImageIndex ?? 0]?.imageUrl ?? null,
}));

// GDriveImage pulls in AuthContext + useGDriveMedia (network, tokens).
// The nav panel only uses it as a thumbnail view, so rendering a plain
// <img> with the same props is sufficient for the structural assertions.
vi.mock('@/components/shared/GDriveImage', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  GDriveImage: ({ src, alt, className }: { src?: string; alt?: string; className?: string }) => (
    <img src={src} alt={alt} className={className} data-testid="gdrive-image-mock" />
  ),
}));

import { CharactersNavigationPanel } from '@/components/WorldEditor/navigation/CharactersNavigationPanel';
import type { Character, Entity } from '@/types/ScribomateBookData';

const mockCharacters: Character[] = [
  {
    _id: 'char-1',
    name: 'Hero',
    description: 'The main hero',
  },
  {
    _id: 'char-2',
    name: 'Villain',
    description: 'The antagonist',
  },
];

const mockEntities: Entity[] = [
  {
    id: 'char-1',
    worldId: 'world-1',
    entityType: 'character',
    name: 'Hero',
    description: 'The main hero',
    data: {},
    imageData: {
      images: [{ imageUrl: 'https://example.com/hero.jpg', storagePath: '', prompt: 'hero portrait', generatedAt: '2024-01-01' }],
      activeImageIndex: 0,
    },
  },
  {
    id: 'char-2',
    worldId: 'world-1',
    entityType: 'character',
    name: 'Villain',
    description: 'The antagonist',
    data: {},
    imageData: null,
  },
];

describe('CharactersNavigationPanel', () => {
  const defaultProps = {
    characters: mockCharacters,
    characterEntities: mockEntities,
    isLoading: false,
    selectedCharacterId: null,
    onSelectCharacter: vi.fn(),
    onCreateCharacter: vi.fn(),
    isExpanded: true,
    onToggle: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders panel header with character count', () => {
    render(<CharactersNavigationPanel {...defaultProps} />);

    expect(screen.getByText('Characters')).toBeDefined();
    expect(screen.getByText('(2)')).toBeDefined();
  });

  it('renders character list when expanded', () => {
    render(<CharactersNavigationPanel {...defaultProps} />);

    expect(screen.getByText('Hero')).toBeDefined();
    expect(screen.getByText('Villain')).toBeDefined();
  });

  it('does not show list when collapsed', () => {
    render(<CharactersNavigationPanel {...defaultProps} isExpanded={false} />);

    expect(screen.queryByText('Hero')).toBeNull();
    expect(screen.queryByText('Villain')).toBeNull();
  });

  it('calls onToggle when header is clicked', () => {
    const onToggle = vi.fn();
    render(<CharactersNavigationPanel {...defaultProps} onToggle={onToggle} />);

    const header = screen.getByRole('button', { name: /Characters/ });
    fireEvent.click(header);

    expect(onToggle).toHaveBeenCalled();
  });

  it('calls onSelectCharacter when character is clicked', () => {
    const onSelectCharacter = vi.fn();
    render(<CharactersNavigationPanel {...defaultProps} onSelectCharacter={onSelectCharacter} />);

    const characterButton = screen.getByText('Hero').closest('button');
    fireEvent.click(characterButton!);

    expect(onSelectCharacter).toHaveBeenCalledWith('char-1');
  });

  it('highlights selected character', () => {
    render(<CharactersNavigationPanel {...defaultProps} selectedCharacterId="char-1" />);

    const heroButton = screen.getByText('Hero').closest('button');
    expect(heroButton?.className).toContain('bg-accent-violet');
  });

  it('calls onCreateCharacter when Add Character button is clicked', () => {
    const onCreateCharacter = vi.fn();
    render(<CharactersNavigationPanel {...defaultProps} onCreateCharacter={onCreateCharacter} />);

    const createButton = screen.getByText('Add Character');
    fireEvent.click(createButton);

    expect(onCreateCharacter).toHaveBeenCalled();
  });

  it('shows loading state', () => {
    render(<CharactersNavigationPanel {...defaultProps} characters={[]} isLoading={true} />);

    expect(screen.getByText('Loading characters...')).toBeDefined();
  });

  it('shows empty state when no characters', () => {
    render(<CharactersNavigationPanel {...defaultProps} characters={[]} />);

    expect(screen.getByText('No characters yet')).toBeDefined();
  });

  it('renders character avatar when image data exists', () => {
    render(<CharactersNavigationPanel {...defaultProps} />);

    const heroImage = screen.getByAltText('Hero');
    expect(heroImage).toBeDefined();
    expect(heroImage.getAttribute('src')).toBe('https://example.com/hero.jpg');
  });
});
