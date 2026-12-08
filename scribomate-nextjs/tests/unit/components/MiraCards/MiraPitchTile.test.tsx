// @vitest-environment jsdom
/**
 * MiraPitchTile — playable vs locked rendering.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { MiraPitchTile } from '@/components/MiraCards/MiraPitchTile';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: { card?: string; count?: number }) =>
      opts ? `${k}:${JSON.stringify(opts)}` : k,
    i18n: { language: 'de' },
  }),
}));

const playablePitch = {
  id: 'lina-dragon-laugh',
  ageRange: { min: 4, max: 8 },
  durationMin: 8,
  mood: 'mut',
  i18n: {
    de: { title: 'Lina und der Drache', blurb: 'Eine mutige Prinzessin…' },
    en: { title: 'Lina and the dragon', blurb: 'A brave princess…' },
  },
  imageUrl: 'https://example.com/lina.webp',
  requires: {
    hero: 'hero-dragon',
    setting: 'setting-echo-wood',
    conflict: 'conflict-lost-laugh',
  },
  playable: true,
  missingCardIds: [],
};

const lockedPitch = {
  ...playablePitch,
  id: 'mortimer-library-name',
  ageRange: { min: 3, max: 6 },
  durationMin: 5,
  mood: 'gemütlich',
  i18n: {
    de: { title: 'Mortimer und das verlegte Buch', blurb: 'Ein Tunnel zu viel…' },
    en: { title: 'Mortimer and the book', blurb: 'One tunnel…' },
  },
  imageUrl: null,
  requires: {
    hero: 'hero-mole',
    setting: 'setting-library-under-hill',
    conflict: 'conflict-forgotten-name',
  },
  playable: false,
  missingCardIds: ['hero-mole', 'setting-library-under-hill'],
};

const emptyImageUrls = new Map<string, string>();

describe('MiraPitchTile', () => {
  it('renders title + blurb in current locale', () => {
    render(<MiraPitchTile pitch={playablePitch} locale="de" imageUrls={emptyImageUrls} />);
    expect(screen.getByText('Lina und der Drache')).toBeTruthy();
    expect(screen.getByText('Eine mutige Prinzessin…')).toBeTruthy();
  });

  it('shows play CTA when playable=true', () => {
    const onPlay = vi.fn();
    const { container } = render(
      <MiraPitchTile pitch={playablePitch} locale="de" imageUrls={emptyImageUrls} onPlay={onPlay} />,
    );
    // Should contain a button that triggers onPlay
    const buttons = container.querySelectorAll('button');
    expect(buttons.length).toBeGreaterThan(0);
  });

  it('shows lock hint with status badge when playable=false', () => {
    const { container } = render(<MiraPitchTile pitch={lockedPitch} locale="de" imageUrls={emptyImageUrls} />);
    // Status badge in locked state
    expect(container.textContent).toContain('miraCards.tonight.statusLocked');
    // Footer hint prefix ("sammle noch …", "still collect …")
    expect(container.textContent).toContain('miraCards.tonight.lockedHintPrefix');
  });

  it('renders no img elements when no card images are provided', () => {
    const { container } = render(<MiraPitchTile pitch={lockedPitch} locale="de" imageUrls={emptyImageUrls} />);
    const img = container.querySelector('img');
    expect(img).toBeNull();
  });
});
