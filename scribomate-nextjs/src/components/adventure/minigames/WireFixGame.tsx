'use client';

/**
 * Wire Fix — Game Component
 *
 * 4-wire-to-4-socket permutation puzzle. Click a wire, then a socket to
 * connect; click an already-connected wire to disconnect. Submit when
 * all 4 wires are connected. Limited attempts per difficulty.
 *
 * UI: left column = wires (colored), right column = sockets (colored).
 * Active wire highlighted with ring. SVG overlay draws connection lines.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/wire-fix/engine';
import type { WireIndex } from '@/lib/services/adventure/minigames/wire-fix/types';
import { WIRE_COUNT } from '@/lib/services/adventure/minigames/wire-fix/types';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  seed?: number;
  narrativeHook?: { de?: string; en?: string };
  onResolve: (result: MiniGameResult) => void;
}

// Color palette for the 4 wires (left column) and the 4 sockets (right column).
// Wire colors are intentionally NOT correlated with socket colors — the puzzle
// is to find the correct mapping, not to "match colors".
const WIRE_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#f97316'] as const; // red, blue, green, orange
const SOCKET_COLORS = ['#a855f7', '#f59e0b', '#06b6d4', '#ec4899'] as const; // purple, amber, cyan, pink

const WIRE_INDICES: ReadonlyArray<WireIndex> = [0, 1, 2, 3];

// SVG viewBox is 400×320. Buttons in a flex justify-around column with py-2
// land their centers at y = 46, 122, 198, 274 → wireY = 46 + idx*76.
const SVG_VIEWBOX_W = 400;
const SVG_VIEWBOX_H = 320;
const ROW_FIRST_Y = 46;
const ROW_STEP_Y = 76;
const SVG_LINE_X1 = 90;
const SVG_LINE_X2 = 310;

export function WireFixGame({ difficulty, seed, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [activeWire, setActiveWire] = useState<WireIndex | null>(null);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined } });
    setActiveWire(null);
  }, [sessionId, difficulty, seed]);

  // Countdown timer — runs while phase==='connecting'. Pure UI timer, NOT job-polling.
  // Display ticks at 4 Hz (every 250ms) — fast enough to be smooth, low overhead.
  const [remainingSec, setRemainingSec] = useState(0);
  useEffect(() => {
    if (state.phase !== 'connecting' || state.timeLimitMs <= 0) {
      setRemainingSec(Math.ceil(state.timeLimitMs / 1000));
      return;
    }
    const startTs = performance.now();
    const tick = () => {
      const elapsed = performance.now() - startTs;
      const leftMs = state.timeLimitMs - elapsed;
      setRemainingSec(Math.max(0, Math.ceil(leftMs / 1000)));
      if (leftMs <= 0) dispatch({ type: 'timeout' });
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [state.phase, state.timeLimitMs, sessionId]);

  const handleWireClick = useCallback((idx: WireIndex) => {
    if (state.phase !== 'connecting') return;
    if (state.currentConnections[idx] !== null) {
      // Already connected → click disconnects
      dispatch({ type: 'disconnect', wireIndex: idx });
      setActiveWire(null);
    } else {
      // Mark as active for next socket-click
      setActiveWire(idx);
    }
  }, [state.phase, state.currentConnections]);

  const handleSocketClick = useCallback((socketIdx: WireIndex) => {
    if (state.phase !== 'connecting') return;
    if (activeWire === null) return;
    dispatch({ type: 'connect', wireIndex: activeWire, socketIndex: socketIdx });
    setActiveWire(null);
  }, [state.phase, activeWire]);

  const handleSubmit = useCallback(() => {
    dispatch({ type: 'submit' });
    setActiveWire(null);
  }, []);

  const handleRetry = useCallback(() => {
    setSessionId((id) => id + 1);
  }, []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen
        result={state.result}
        onAccept={onResolve}
        onRetry={handleRetry}
      />
    );
  }

  const hookText =
    narrativeHook?.[i18n.language as 'de' | 'en'] ?? narrativeHook?.de ?? narrativeHook?.en ?? null;

  const allConnected = state.currentConnections.every((c) => c !== null);

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.wireFix.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.wireFix.instruction')}
        </p>
      </div>

      <div className="flex w-full max-w-md items-center justify-between gap-4 text-sm font-medium" aria-live="polite">
        <span className="text-text-secondary">Attempts left: {state.attemptsLeft}</span>
        <span
          className={[
            'rounded-md px-2 py-0.5 font-mono font-bold tabular-nums',
            remainingSec <= 5
              ? 'bg-red-600 text-white'
              : remainingSec <= 10
                ? 'bg-amber-500 text-black'
                : 'bg-black/30 text-text-secondary',
          ].join(' ')}
        >
          ⏱ {Math.floor(remainingSec / 60)}:{(remainingSec % 60).toString().padStart(2, '0')}
        </span>
      </div>

      {/* Wire / Socket panel with SVG connection overlay */}
      <div className="relative h-80 w-full max-w-md">
        <svg
          className="absolute inset-0 h-full w-full pointer-events-none"
          viewBox={`0 0 ${SVG_VIEWBOX_W} ${SVG_VIEWBOX_H}`}
          preserveAspectRatio="none"
        >
          {WIRE_INDICES.map((wireIdx) => {
            const socketIdx = state.currentConnections[wireIdx];
            if (socketIdx === null) return null;
            const wireY = ROW_FIRST_Y + wireIdx * ROW_STEP_Y;
            const socketY = ROW_FIRST_Y + socketIdx * ROW_STEP_Y;
            return (
              <line
                key={wireIdx}
                x1={SVG_LINE_X1}
                y1={wireY}
                x2={SVG_LINE_X2}
                y2={socketY}
                stroke={WIRE_COLORS[wireIdx]}
                strokeWidth={3}
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        {/* Wires (left) */}
        <div className="absolute left-0 top-0 flex h-full flex-col justify-around py-2">
          {WIRE_INDICES.map((idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleWireClick(idx)}
              disabled={state.phase !== 'connecting'}
              className={[
                'h-12 w-20 rounded-md font-medium text-white transition-all',
                activeWire === idx ? 'ring-4 ring-mint-500 scale-105' : '',
                state.currentConnections[idx] !== null ? 'opacity-60' : '',
              ].join(' ')}
              style={{ backgroundColor: WIRE_COLORS[idx] }}
              aria-label={`Wire ${idx + 1}`}
            >
              W{idx + 1}
            </button>
          ))}
        </div>

        {/* Sockets (right) */}
        <div className="absolute right-0 top-0 flex h-full flex-col justify-around py-2">
          {WIRE_INDICES.map((idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSocketClick(idx)}
              disabled={state.phase !== 'connecting' || activeWire === null}
              className="h-12 w-20 rounded-md font-medium text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              style={{ backgroundColor: SOCKET_COLORS[idx] }}
              aria-label={`Socket ${idx + 1}`}
            >
              S{idx + 1}
            </button>
          ))}
        </div>
      </div>

      <Button
        variant="cta"
        onClick={handleSubmit}
        disabled={!allConnected || state.phase !== 'connecting'}
      >
        {t('adventure.minigames.wireFix.checkButton')}
      </Button>

      {/* Attempt history */}
      {state.attempts.length > 0 && (
        <div className="w-full max-w-sm space-y-1 rounded-lg border border-border bg-black/20 p-3">
          {state.attempts.map((a, i) => (
            <div key={i} className="flex items-center justify-between text-sm">
              <span className="text-text-muted">Try {i + 1}:</span>
              <div className="flex gap-1.5">
                {a.perWireCorrect.map((c, j) => (
                  <span
                    key={j}
                    className={c ? 'text-green-500' : 'text-red-500'}
                    title={`Wire ${j + 1}: ${c ? 'correct' : 'wrong'}`}
                  >
                    {c ? '✓' : '✗'}
                  </span>
                ))}
              </div>
              <span className="text-xs text-text-muted">{a.correctCount}/{WIRE_COUNT}</span>
            </div>
          ))}
        </div>
      )}

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
