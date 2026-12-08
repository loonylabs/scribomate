// @vitest-environment jsdom
/**
 * PlayerCover — cover resolution hierarchy:
 *   1. illustrationMediaRef → <GDriveImage>
 *   2. fallbackImageUrl (Mira hero card) → plain <img>
 *   3. <BookCover>
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

vi.mock('@/components/shared/GDriveImage', () => ({
  GDriveImage: ({ alt }: { alt: string }) => (
    <div data-testid="gdrive-image">{alt}</div>
  ),
}));
vi.mock('@/components/shared/BookCover', () => ({
  BookCover: () => <div data-testid="book-cover" />,
}));

import { PlayerCover } from '@/components/listen/PlayerCover';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

const book = { id: 'book-1', title: 'Mein Buch' };
const mediaRef: MediaRef = {
  kind: 'gdrive',
  fileId: 'file-abc',
  cachePolicy: 'immutable-long',
};

describe('PlayerCover', () => {
  it('renders GDriveImage when a MediaRef exists (takes precedence over fallback)', () => {
    render(
      <PlayerCover
        book={book}
        illustrationMediaRef={mediaRef}
        fallbackImageUrl="https://x/hero.webp"
      />,
    );
    expect(screen.getByTestId('gdrive-image')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByTestId('book-cover')).toBeNull();
  });

  it('renders the Mira fallback <img> when no MediaRef but a fallback URL is set', () => {
    render(
      <PlayerCover
        book={book}
        illustrationMediaRef={null}
        fallbackImageUrl="https://x/hero.webp"
      />,
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('https://x/hero.webp');
    expect(screen.queryByTestId('gdrive-image')).toBeNull();
    expect(screen.queryByTestId('book-cover')).toBeNull();
  });

  it('falls back to BookCover when neither MediaRef nor fallback URL is present', () => {
    render(<PlayerCover book={book} />);
    expect(screen.getByTestId('book-cover')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByTestId('gdrive-image')).toBeNull();
  });
});
