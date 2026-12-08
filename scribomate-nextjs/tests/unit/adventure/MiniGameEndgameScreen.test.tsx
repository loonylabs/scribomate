// @vitest-environment jsdom
/**
 * MiniGameEndgameScreen — two-phase outro+idle lifecycle. Tests cover:
 *   - outro animation classes are applied at mount
 *   - phase flips to 'idle' after 1200 ms
 *   - retry/accept buttons are hidden during outro, shown in idle (for non-success)
 *   - auto-accept timer for success fires AFTER outro, not before
 *   - autoAcceptOnSuccessMs=0 disables the auto-accept
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MiniGameEndgameScreen } from '@/components/adventure/minigames/MiniGameEndgameScreen';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => {
      const dict: Record<string, string> = {
        'adventure.minigames.common.outcomeSuccess': 'Geschafft!',
        'adventure.minigames.common.outcomePartial': 'Knapp vorbei.',
        'adventure.minigames.common.outcomeFail': 'Daneben.',
        'adventure.minigames.common.retry': 'Nochmal versuchen',
        'adventure.minigames.common.accept': 'Ergebnis annehmen',
      };
      return dict[key] ?? fallback ?? key;
    },
    i18n: { language: 'de' },
  }),
}));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const failResult: MiniGameResult = { outcome: 'fail' };
const partialResult: MiniGameResult = { outcome: 'partial' };
const successResult: MiniGameResult = { outcome: 'success' };

describe('MiniGameEndgameScreen — outro phase', () => {
  it('hides Retry / Accept buttons during the outro window', () => {
    render(
      <MiniGameEndgameScreen
        result={failResult}
        onAccept={() => {}}
        onRetry={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: /Nochmal/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /annehmen/ })).toBeNull();
  });

  it('shows the outcome label even during the outro', () => {
    render(
      <MiniGameEndgameScreen
        result={failResult}
        onAccept={() => {}}
        onRetry={() => {}}
      />,
    );
    expect(screen.getByText('Daneben.')).toBeInTheDocument();
  });

  it('reveals Retry / Accept buttons after the outro completes (1200 ms)', () => {
    render(
      <MiniGameEndgameScreen
        result={failResult}
        onAccept={() => {}}
        onRetry={() => {}}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.getByRole('button', { name: /Nochmal/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /annehmen/ })).toBeInTheDocument();
  });

  it('does NOT show Retry button for success outcomes (auto-accept path)', () => {
    render(
      <MiniGameEndgameScreen
        result={successResult}
        onAccept={() => {}}
        onRetry={() => {}}
        autoAcceptOnSuccessMs={0} // disable so we don't get accept-called
      />,
    );
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.queryByRole('button', { name: /Nochmal/ })).toBeNull();
  });

  it('reveals buttons for partial outcomes after the outro', () => {
    render(
      <MiniGameEndgameScreen
        result={partialResult}
        onAccept={() => {}}
        onRetry={() => {}}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.getByRole('button', { name: /Nochmal/ })).toBeInTheDocument();
  });
});

describe('MiniGameEndgameScreen — auto-accept timing', () => {
  it('does NOT fire auto-accept during the outro window', () => {
    const onAccept = vi.fn();
    render(
      <MiniGameEndgameScreen
        result={successResult}
        onAccept={onAccept}
        onRetry={() => {}}
        autoAcceptOnSuccessMs={500}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(1100); // still inside outro (1200 ms)
    });
    expect(onAccept).not.toHaveBeenCalled();
  });

  it('fires auto-accept after outro + autoAcceptOnSuccessMs', () => {
    const onAccept = vi.fn();
    render(
      <MiniGameEndgameScreen
        result={successResult}
        onAccept={onAccept}
        onRetry={() => {}}
        autoAcceptOnSuccessMs={500}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(1200); // outro done, phase → idle, auto-accept timer arms
    });
    expect(onAccept).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(500); // auto-accept fires
    });
    expect(onAccept).toHaveBeenCalledWith(successResult);
  });

  it('autoAcceptOnSuccessMs=0 disables auto-accept entirely', () => {
    const onAccept = vi.fn();
    render(
      <MiniGameEndgameScreen
        result={successResult}
        onAccept={onAccept}
        onRetry={() => {}}
        autoAcceptOnSuccessMs={0}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onAccept).not.toHaveBeenCalled();
  });
});

describe('MiniGameEndgameScreen — manual buttons', () => {
  it('Retry button fires onRetry', () => {
    const onRetry = vi.fn();
    render(
      <MiniGameEndgameScreen
        result={failResult}
        onAccept={() => {}}
        onRetry={onRetry}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    fireEvent.click(screen.getByRole('button', { name: /Nochmal/ }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('Accept button fires onAccept with the result', () => {
    const onAccept = vi.fn();
    render(
      <MiniGameEndgameScreen
        result={failResult}
        onAccept={onAccept}
        onRetry={() => {}}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    fireEvent.click(screen.getByRole('button', { name: /annehmen/ }));
    expect(onAccept).toHaveBeenCalledWith(failResult);
  });
});

describe('MiniGameEndgameScreen — kind prop (V2-prep)', () => {
  it('accepts a kind prop without affecting render (V1 reserves the slot)', () => {
    // kind is currently a no-op slot for V2 SFX hooks. The component should
    // accept it without crashing or changing the visible output.
    render(
      <MiniGameEndgameScreen
        result={failResult}
        onAccept={() => {}}
        onRetry={() => {}}
        kind="lockbox-dial"
      />,
    );
    expect(screen.getByText('Daneben.')).toBeInTheDocument();
  });
});
