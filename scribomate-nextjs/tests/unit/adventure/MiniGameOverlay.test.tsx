// @vitest-environment jsdom
/**
 * MiniGameOverlay — two-phase lifecycle: intro → playing. Tests verify
 * the phase transition without actually mounting the kind-specific game
 * components (those have their own tests).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MiniGameOverlay } from '@/components/adventure/minigames/MiniGameOverlay';
import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => {
      const dict: Record<string, string> = {
        'adventure.minigames.lockboxDial.title': 'Lockbox',
        'adventure.minigames.lockboxDial.instruction': 'Drehe das Rad.',
        'adventure.minigames.sequencePuzzle.title': 'Reihenfolge',
        'adventure.minigames.sequencePuzzle.instruction': 'Sortiere.',
        'adventure.minigames.sequencePuzzle.promptLabel': 'Aufgabe',
        'adventure.minigames.sequencePuzzle.submit': 'Submit',
        'adventure.minigames.common.startButton': "Los geht's",
        'adventure.minigames.common.howToPlayHeading': 'So spielst du',
        'adventure.minigames.common.cancel': 'Abbrechen',
      };
      return dict[key] ?? fallback ?? key;
    },
    i18n: { language: 'de' },
  }),
}));

// Stub out the lockbox game so we don't need to drive its full state machine
// here — the overlay test only cares whether the phase flipped from intro
// to playing.
vi.mock('@/components/adventure/minigames/LockboxDialGame', () => ({
  LockboxDialGame: () => <div data-testid="lockbox-mounted">Lockbox running</div>,
}));

const lockboxConfig: MiniGameConfig = {
  kind: 'lockbox-dial',
  difficulty: 'medium',
};

describe('MiniGameOverlay — phase lifecycle', () => {
  it('mounts in the intro phase by default', () => {
    render(<MiniGameOverlay config={lockboxConfig} onResolve={() => {}} />);
    expect(screen.getByText('Lockbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Los geht/ })).toBeInTheDocument();
    // Game itself is not yet mounted.
    expect(screen.queryByTestId('lockbox-mounted')).toBeNull();
  });

  it('transitions to the playing phase when the start button is clicked', () => {
    render(<MiniGameOverlay config={lockboxConfig} onResolve={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Los geht/ }));
    expect(screen.getByTestId('lockbox-mounted')).toBeInTheDocument();
    // Intro is now gone.
    expect(screen.queryByText('Lockbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Los geht/ })).toBeNull();
  });
});

/**
 * Regression: narrativeHook arrives with `[[id|displayText]]` inline markers
 * (LLM build-pipeline output; e.g. `[[__player_self__|Wendel]]`). The mini-game
 * modal is a leaf-render context — no skeleton, no hotspot semantics — so the
 * marker markup MUST collapse to its plain display text before reaching the
 * kind-specific game component. Otherwise the player sees raw `[[…|…]]` text.
 *
 * The fix lives centrally in the renderer so all ~30 game components benefit
 * from a single sanitisation point.
 *
 * Shape of a real build-pipeline case (sequence-puzzle DARE); text invented.
 */
describe('MiniGameOverlay — narrativeHook inline-marker sanitisation', () => {
  const hookedConfig: MiniGameConfig = {
    kind: 'sequence-puzzle',
    difficulty: 'medium',
    prompt: { de: 'Sortiere die Schritte', en: 'Sort the steps' },
    steps: [
      { id: 's1', text: { de: 'Erstes', en: 'First' } },
      { id: 's2', text: { de: 'Zweites', en: 'Second' } },
      { id: 's3', text: { de: 'Drittes', en: 'Third' } },
      { id: 's4', text: { de: 'Viertes', en: 'Fourth' } },
    ],
    narrativeHook: {
      de: 'Die Karte ist an den Rändern ganz zerknittert. [[__player_self__|Wendel]] muss sich genau an die Reihenfolge erinnern.',
      en: '[[__player_self__|Wendel]] must remember the order of the symbols.',
    },
  };

  it('renders narrativeHook displayText without raw [[…|…]] markup', () => {
    render(<MiniGameOverlay config={hookedConfig} onResolve={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Los geht/ }));

    // DisplayText survives — the player sees the natural word ("Wendel").
    expect(
      screen.getByText(/Die Karte ist an den Rändern ganz zerknittert\. Wendel muss sich genau/),
    ).toBeInTheDocument();

    // Raw marker markup must NOT leak into the DOM.
    expect(document.body.textContent).not.toContain('[[');
    expect(document.body.textContent).not.toContain('__player_self__');
    expect(document.body.textContent).not.toContain(']]');
  });
});

/**
 * Cancel-button contract: clicking "Abbrechen" must resolve with the
 * distinct `'cancel'` outcome (not `'fail'`), so the shell can short-
 * circuit without appending a fail-turn to the chat. Tested via
 * SequencePuzzleGame as a representative — the other 28 games follow the
 * same `onClick={() => onResolve({ outcome: 'cancel' })}` pattern.
 */
describe('MiniGameOverlay — cancel outcome contract', () => {
  const cancelableConfig: MiniGameConfig = {
    kind: 'sequence-puzzle',
    difficulty: 'easy',
    prompt: { de: 'Sortiere', en: 'Sort' },
    steps: [
      { id: 's1', text: { de: 'A', en: 'A' } },
      { id: 's2', text: { de: 'B', en: 'B' } },
      { id: 's3', text: { de: 'C', en: 'C' } },
      { id: 's4', text: { de: 'D', en: 'D' } },
    ],
  };

  it('Abbrechen resolves with outcome "cancel", not "fail"', () => {
    const onResolve = vi.fn();
    render(<MiniGameOverlay config={cancelableConfig} onResolve={onResolve} />);
    fireEvent.click(screen.getByRole('button', { name: /Los geht/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));

    expect(onResolve).toHaveBeenCalledTimes(1);
    expect(onResolve).toHaveBeenCalledWith({ outcome: 'cancel' });
  });
});
