// @vitest-environment jsdom
/**
 * AdventureIntroSequence — animated 3-block onboarding tests.
 *
 * Focus on observable behaviour:
 *   - All 3 blocks present in the DOM from the first render (just hidden
 *     via opacity, so the layout doesn't jump)
 *   - Each block reveal-class transitions from `opacity-0` to `opacity-100`
 *     on the staggered cascade
 *   - onComplete fires once the final reveal has settled
 *   - Player name from the playerStanza block is rendered verbatim
 *
 * setTimeout cascade is deterministic — fake timers cover the whole flow
 * without flakiness.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { AdventureIntroSequence } from '@/components/adventure/AdventureIntroSequence';
import type { AdventureIntro } from '@/shared/types/adventure.types';
import React from 'react';

const intro: AdventureIntro = {
  opening: { de: 'Der Wind über dem Pass trägt Asche.' },
  playerStanza: { de: 'Du bist Mira. Klein, aber zäh.' },
  situation: { de: 'Etwas brennt in der Ferne.' },
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AdventureIntroSequence', () => {
  it('renders all three blocks in the DOM immediately (hidden via opacity)', () => {
    render(
      <AdventureIntroSequence intro={intro} locale="de" onComplete={vi.fn()} />,
    );
    expect(screen.getByText('Der Wind über dem Pass trägt Asche.')).toBeTruthy();
    expect(screen.getByText('Du bist Mira. Klein, aber zäh.')).toBeTruthy();
    expect(screen.getByText('Etwas brennt in der Ferne.')).toBeTruthy();
  });

  it('starts with all blocks hidden, then reveals them in cascade', () => {
    const { container } = render(
      <AdventureIntroSequence intro={intro} locale="de" onComplete={vi.fn()} />,
    );

    const blocks = container.querySelectorAll('.transition-all');
    expect(blocks.length).toBe(3);

    // Initial state — all 3 blocks hidden.
    expect(blocks[0].className).toContain('opacity-0');
    expect(blocks[1].className).toContain('opacity-0');
    expect(blocks[2].className).toContain('opacity-0');

    // First reveal at +50ms.
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(container.querySelectorAll('.opacity-100').length).toBe(1);

    // Second reveal at +1000ms (total elapsed 1000ms).
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelectorAll('.opacity-100').length).toBe(2);

    // Third reveal at +2000ms (total elapsed 2000ms).
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelectorAll('.opacity-100').length).toBe(3);
  });

  it('calls onComplete once after the full sequence finishes', () => {
    const onComplete = vi.fn();
    render(
      <AdventureIntroSequence intro={intro} locale="de" onComplete={onComplete} />,
    );

    // Before the full cascade: not yet called.
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(onComplete).not.toHaveBeenCalled();

    // After the completion delay: called exactly once.
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('renders the player name verbatim in the playerStanza block', () => {
    const introWithName: AdventureIntro = {
      opening: { de: 'Welt.' },
      playerStanza: { de: 'Du bist Lina. Eine Wahrnehmerin.' },
      situation: { de: 'Etwas wartet.' },
    };
    render(
      <AdventureIntroSequence intro={introWithName} locale="de" onComplete={vi.fn()} />,
    );
    // Player name must survive the rendering — no truncation, no swapping.
    expect(screen.getByText('Du bist Lina. Eine Wahrnehmerin.')).toBeTruthy();
  });

  it('falls back to the de key when the en key is missing and locale=en', () => {
    render(
      <AdventureIntroSequence intro={intro} locale="en" onComplete={vi.fn()} />,
    );
    // intro only has 'de' keys — falls back gracefully without crashing
    expect(screen.getByText('Der Wind über dem Pass trägt Asche.')).toBeTruthy();
  });

  it('renders the en key when present and locale=en', () => {
    const bilingual: AdventureIntro = {
      opening: { de: 'A_de', en: 'A_en' },
      playerStanza: { de: 'B_de', en: 'B_en' },
      situation: { de: 'C_de', en: 'C_en' },
    };
    render(
      <AdventureIntroSequence intro={bilingual} locale="en" onComplete={vi.fn()} />,
    );
    expect(screen.getByText('A_en')).toBeTruthy();
    expect(screen.getByText('B_en')).toBeTruthy();
    expect(screen.getByText('C_en')).toBeTruthy();
  });

  it('clears timers on unmount (no late onComplete after unmount)', () => {
    const onComplete = vi.fn();
    const { unmount } = render(
      <AdventureIntroSequence intro={intro} locale="de" onComplete={onComplete} />,
    );
    unmount();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('renders all blocks fully revealed on first paint when instant=true', () => {
    const { container } = render(
      <AdventureIntroSequence
        intro={intro}
        locale="de"
        onComplete={vi.fn()}
        instant
      />,
    );
    // All three blocks are in the DOM and already opacity-100 — no animation.
    expect(container.querySelectorAll('.opacity-100').length).toBe(3);
    expect(container.querySelectorAll('.opacity-0').length).toBe(0);
  });

  it('does not call onComplete when instant=true (no animation cycle)', () => {
    const onComplete = vi.fn();
    render(
      <AdventureIntroSequence
        intro={intro}
        locale="de"
        onComplete={onComplete}
        instant
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    // instant render skips the cascade — parent already set the gate state
    // that triggered instant=true, so onComplete would be a no-op anyway.
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('survives parent re-renders without resetting the cascade (regression)', () => {
    // Repro for the "intro animates permanently" bug: when the parent passes
    // a fresh inline onComplete on every render, the child's run-once effect
    // must not reset revealedCount mid-animation.
    const onComplete = vi.fn();
    function Wrapper() {
      const [tick, setTick] = React.useState(0);
      React.useEffect(() => {
        // Trigger several parent re-renders during the animation window.
        const ids = [
          setTimeout(() => setTick(1), 200),
          setTimeout(() => setTick(2), 600),
          setTimeout(() => setTick(3), 1500),
        ];
        return () => ids.forEach(clearTimeout);
      }, []);
      return (
        <div data-tick={tick}>
          <AdventureIntroSequence
            intro={intro}
            locale="de"
            // Inline arrow on purpose — mirrors the production parent.
            onComplete={() => onComplete()}
          />
        </div>
      );
    }

    const { container } = render(<Wrapper />);

    // Drive the full cascade + the parent re-render storm.
    act(() => {
      vi.advanceTimersByTime(3500);
    });

    // All three blocks must be revealed — no reset back to opacity-0.
    expect(container.querySelectorAll('.opacity-100').length).toBe(3);
    // onComplete fires exactly once even with the re-renders.
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
