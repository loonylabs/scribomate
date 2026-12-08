// @vitest-environment jsdom
/**
 * MiniGameIntroScreen — first phase of MiniGameOverlay. Shows the
 * kind-specific title + how-to-play instruction (pulled from
 * `adventure.minigames.<camelCaseKind>.{title,instruction}`) plus a
 * generic "Los geht's" CTA that flips the overlay to the playing phase.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MiniGameIntroScreen } from '@/components/adventure/minigames/MiniGameIntroScreen';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => {
      const dict: Record<string, string> = {
        'adventure.minigames.lockboxDial.title': 'Lockbox',
        'adventure.minigames.lockboxDial.instruction': 'Drehe das Rad in den grünen Bereich.',
        'adventure.minigames.simonSays.title': 'Folge der Sequenz',
        'adventure.minigames.simonSays.instruction': 'Merke dir die Reihenfolge.',
        'adventure.minigames.common.startButton': "Los geht's",
        'adventure.minigames.common.howToPlayHeading': 'So spielst du',
      };
      return dict[key] ?? fallback ?? key;
    },
  }),
}));

describe('MiniGameIntroScreen', () => {
  it('renders the kind-specific title from i18n', () => {
    render(<MiniGameIntroScreen kind="lockbox-dial" onStart={() => {}} />);
    expect(screen.getByText('Lockbox')).toBeInTheDocument();
  });

  it('renders the kind-specific instruction from i18n', () => {
    render(<MiniGameIntroScreen kind="lockbox-dial" onStart={() => {}} />);
    expect(screen.getByText(/Drehe das Rad/)).toBeInTheDocument();
  });

  it('translates kebab-case kind to camelCase i18n key (simon-says → simonSays)', () => {
    render(<MiniGameIntroScreen kind="simon-says" onStart={() => {}} />);
    expect(screen.getByText('Folge der Sequenz')).toBeInTheDocument();
  });

  it('fires onStart when the CTA button is clicked', () => {
    const onStart = vi.fn();
    render(<MiniGameIntroScreen kind="lockbox-dial" onStart={onStart} />);
    fireEvent.click(screen.getByRole('button', { name: /Los geht/ }));
    expect(onStart).toHaveBeenCalledOnce();
  });

  it('renders a how-to-play heading + the instruction inside the panel', () => {
    render(<MiniGameIntroScreen kind="lockbox-dial" onStart={() => {}} />);
    expect(screen.getByText('So spielst du')).toBeInTheDocument();
  });

  it('falls back to the raw kind when no i18n title is registered', () => {
    render(<MiniGameIntroScreen kind={'made-up-kind' as never} onStart={() => {}} />);
    // Title falls back to the kebab-case kind itself.
    expect(screen.getByText('made-up-kind')).toBeInTheDocument();
  });
});
