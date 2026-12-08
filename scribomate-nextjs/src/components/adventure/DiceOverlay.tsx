/**
 * DiceOverlay — Full-screen W6 animation.
 *
 * Triggered when a turn's events include rollRequired + rollResult.
 * Server returns the final value immediately; client delays the reveal
 * for ~2.3s of animation so the player feels the roll.
 *
 * Visual: classic pip-dotted W6 with CSS-rotated cube → settle → reveal.
 * Color tints by level: success=green / partial=amber / fail=red.
 */
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface DiceOverlayProps {
  open: boolean;
  raw: number;
  level: 'fail' | 'partial' | 'success';
  onComplete: () => void;
}

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

// Newton-Raphson cubic-bezier solver — mirrors the CSS easing exactly.
function makeBezierEasing(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number): number => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const dx = sampleX(t) - x;
      if (Math.abs(dx) < 1e-6) break;
      const slope = sampleDX(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= dx / slope;
    }
    return sampleY(t);
  };
}

// Same curve as the CSS keyframe animation: back-out with overshoot.
const easeOutBack = makeBezierEasing(0.34, 1.56, 0.64, 1);
const ANIMATION_MS = 1800;
// Lead time so the new pip lands on screen exactly when the cube reaches
// the edge — covers RAF callback → React commit → paint latency.
const PIP_LEAD_MS = 24;

// Mirrors the CSS keyframes (0%→0°, 30%→360°, 60%→540°, 100%→720°). The
// global easing is applied between each pair of stops, so we re-apply the
// same bezier within each stage to read the true rotateX at any moment.
function getRotationX(elapsedMs: number): number {
  const t = Math.min(elapsedMs / ANIMATION_MS, 1);
  let segStart: number, segEnd: number, rotFrom: number, rotTo: number;
  if (t < 0.3) {
    segStart = 0;
    segEnd = 0.3;
    rotFrom = 0;
    rotTo = 360;
  } else if (t < 0.6) {
    segStart = 0.3;
    segEnd = 0.6;
    rotFrom = 360;
    rotTo = 540;
  } else {
    segStart = 0.6;
    segEnd = 1.0;
    rotFrom = 540;
    rotTo = 720;
  }
  const segProgress = (t - segStart) / (segEnd - segStart);
  return rotFrom + (rotTo - rotFrom) * easeOutBack(segProgress);
}

export function DiceOverlay({ open, raw, level, onComplete }: DiceOverlayProps) {
  const { t } = useTranslation();
  const [pipValue, setPipValue] = useState(() => 1 + Math.floor(Math.random() * 6));
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!open) return;

    // Random initial face — don't leak `raw` or last roll's leftover
    setPipValue(1 + Math.floor(Math.random() * 6));

    const startTime = performance.now();
    let maxSegment = 0; // forward-only; back-out overshoot won't re-trigger
    let rafId = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const elapsed = performance.now() - startTime;

      const rotation = getRotationX(elapsed + PIP_LEAD_MS);
      // Flip on edge crossings (90°, 270°, 450°, 630°) — those are the moments
      // when the flat dice face is on its edge (invisible). Offsetting by 90°
      // means each new segment boundary lands on an edge.
      const segment = Math.floor((rotation + 90) / 180);

      if (segment > maxSegment) {
        maxSegment = segment;
        // segment 4 = 630° edge = final flip before settling on 720° (raw face)
        if (segment >= 4) {
          setPipValue(raw);
        } else {
          setPipValue((prev) => {
            let next: number;
            do {
              next = 1 + Math.floor(Math.random() * 6);
            } while (next === prev || next === raw);
            return next;
          });
        }
      }

      if (elapsed >= ANIMATION_MS) {
        setPipValue(raw); // guarantee final lock even if RAF skipped a frame
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    const completeTimer = setTimeout(() => onCompleteRef.current(), 2300);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      clearTimeout(completeTimer);
    };
  }, [open, raw]);

  if (!open) return null;

  const levelColor =
    level === 'success' ? 'text-green-500' : level === 'partial' ? 'text-amber-500' : 'text-red-500';

  const levelLabel =
    level === 'success'
      ? t('adventure.game.dice.success', 'Erfolg!')
      : level === 'partial'
        ? t('adventure.game.dice.partial', 'Knapp daneben')
        : t('adventure.game.dice.fail', 'Fehlschlag');

  return (
    <div
      role="dialog"
      aria-live="assertive"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-6 animate-fade-in"
    >
      <div className="text-white text-sm mb-2 opacity-80 animate-pulse">
        {t('adventure.game.dice.rolling', 'Würfeln …')}
      </div>

      {/* Dice cube */}
      <div className="dice-cube relative h-32 w-32 bg-white rounded-2xl shadow-2xl flex items-center justify-center p-4 transform-gpu animate-dice-roll">
        <div className="grid grid-cols-3 grid-rows-3 gap-1 w-full h-full">
          {[0, 1, 2].map((row) =>
            [0, 1, 2].map((col) => {
              const hasPip = PIP_LAYOUTS[pipValue]?.some(([r, c]) => r === row && c === col);
              return (
                <div key={`${row}-${col}`} className="flex items-center justify-center">
                  {hasPip && (
                    <div className="h-4 w-4 rounded-full bg-text-primary" />
                  )}
                </div>
              );
            }),
          )}
        </div>
      </div>

      <div className={`text-xl font-bold ${levelColor} animate-fade-in-delayed`}>
        {raw} — {levelLabel}
      </div>

      <style jsx>{`
        @keyframes dice-roll {
          0% {
            transform: rotateX(0deg) rotateY(0deg) scale(0.8);
            opacity: 0;
          }
          30% {
            transform: rotateX(360deg) rotateY(180deg) scale(1.1);
            opacity: 1;
          }
          60% {
            transform: rotateX(540deg) rotateY(360deg) scale(1);
          }
          100% {
            transform: rotateX(720deg) rotateY(360deg) scale(1);
          }
        }
        :global(.animate-dice-roll) {
          animation: dice-roll 1.8s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        @keyframes fade-in {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
        :global(.animate-fade-in) {
          animation: fade-in 0.25s ease-out;
        }
        :global(.animate-fade-in-delayed) {
          opacity: 0;
          animation: fade-in 0.4s ease-out 1.7s forwards;
        }
      `}</style>
    </div>
  );
}
