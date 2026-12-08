'use client';

/**
 * TravelOverlay — travel animation for Adventure Mode.
 *
 * Triggered by AdventureGameShell as soon as `state.currentLocationId`
 * changes (manually via pill / hint click / server-driven). Shows the parchment
 * map as background (shared `<AdventureMapCanvas>`) and animates a
 * player pin along `edgePath(from, to)` with a footprint trail.
 *
 * Timing (~3.8s total):
 *   - 0.0–0.4s   Fade-in
 *   - 0.4–3.0s   Walk (RAF + getPointAtLength on a hidden path)
 *   - 3.0–3.5s   Arrive (pulse + destination pill)
 *   - 3.5–3.8s   Fade-out
 *
 * Tap anywhere after 1s → immediate onComplete.
 * Edge cases (invalid from/to, layout timeout) → instant complete.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, Loader2 } from 'lucide-react';
import { useAdventureMapLayout } from '@/lib/hooks/adventure/useAdventureMapLayout';
import { AdventureMapCanvas } from '@/components/adventure/AdventureMapCanvas';
import type { UseAdventureSfxReturn } from '@/lib/hooks/adventure/useAdventureSfx';
import {
  MAP_W,
  MAP_H,
  edgePath,
} from '@/lib/services/adventure/mapLayout';
import type {
  AdventureSessionState,
  AdventureSkeleton,
} from '@/shared/types/adventure.types';

const FADE_IN_MS = 400;
const WALK_MS = 2600;
const ARRIVE_MS = 500;
const FADE_OUT_MS = 300;
const TOTAL_MS = FADE_IN_MS + WALK_MS + ARRIVE_MS + FADE_OUT_MS;
const SKIP_AVAILABLE_AFTER_MS = 1000;
const LAYOUT_WAIT_TIMEOUT_MS = 800;
const FOOTPRINT_T_VALUES = [0.15, 0.30, 0.45, 0.60, 0.75, 0.90];

type Phase = 'fade-in' | 'walk' | 'arrive' | 'fade-out';

export interface TravelOverlayProps {
  open: boolean;
  fromLocationId: string;
  toLocationId: string;
  adventureId: string;
  skeleton: AdventureSkeleton;
  state: AdventureSessionState;
  locale: 'de' | 'en';
  /** Optional: passed down from the parent, avoids a duplicate SFX preload. */
  sfx?: UseAdventureSfxReturn;
  onComplete: () => void;
}

export function TravelOverlay({
  open,
  fromLocationId,
  toLocationId,
  adventureId,
  skeleton,
  state,
  locale,
  sfx,
  onComplete,
}: TravelOverlayProps) {
  const { t } = useTranslation();
  const layout = useAdventureMapLayout(adventureId, skeleton);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  // Keep sfx out of the effect dep array: useAdventureSfx returns a new
  // object on every render (isReady flip after preload), which would
  // restart the animation effect mid-walk ("walks, jumps back").
  const sfxRef = useRef(sfx);
  sfxRef.current = sfx;

  const [phase, setPhase] = useState<Phase>('fade-in');
  const [progress, setProgress] = useState(0);
  const [canSkip, setCanSkip] = useState(false);
  const [pathReady, setPathReady] = useState(false);
  const pathRef = useRef<SVGPathElement | null>(null);

  const fromNode = useMemo(
    () => layout?.nodes.find((n) => n.id === fromLocationId) ?? null,
    [layout, fromLocationId],
  );
  const toNode = useMemo(
    () => layout?.nodes.find((n) => n.id === toLocationId) ?? null,
    [layout, toLocationId],
  );

  const pathData = useMemo(() => {
    if (!fromNode || !toNode) return null;
    return edgePath(fromNode, toNode, 0);
  }, [fromNode, toNode]);

  const toLocation = skeleton.locations.find((l) => l.id === toLocationId);
  const toName =
    toLocation?.name?.[locale] ?? toLocation?.name?.de ?? toLocationId;

  const setPathRef = useCallback((el: SVGPathElement | null) => {
    pathRef.current = el;
    setPathReady(!!el);
  }, []);

  // Reset on every open toggle / location change
  useEffect(() => {
    if (!open) {
      setPhase('fade-in');
      setProgress(0);
      setCanSkip(false);
    }
  }, [open, fromLocationId, toLocationId]);

  // Main animation loop
  useEffect(() => {
    if (!open) return;

    // Same location → no travel
    if (fromLocationId === toLocationId) {
      onCompleteRef.current();
      return;
    }

    let cancelled = false;
    let rafId = 0;
    const waitStart = performance.now();

    const waitForReady = () => {
      if (cancelled) return;
      if (!layout) {
        if (performance.now() - waitStart > LAYOUT_WAIT_TIMEOUT_MS) {
          onCompleteRef.current();
          return;
        }
        rafId = requestAnimationFrame(waitForReady);
        return;
      }
      if (!fromNode || !toNode) {
        onCompleteRef.current();
        return;
      }
      if (!pathReady || !pathRef.current) {
        rafId = requestAnimationFrame(waitForReady);
        return;
      }
      startAnim();
    };

    const startAnim = () => {
      sfxRef.current?.play('footsteps');
      const animStart = performance.now();
      const loop = () => {
        if (cancelled) return;
        const elapsed = performance.now() - animStart;

        if (elapsed >= SKIP_AVAILABLE_AFTER_MS) setCanSkip(true);

        if (elapsed < FADE_IN_MS) {
          setPhase('fade-in');
          setProgress(0);
        } else if (elapsed < FADE_IN_MS + WALK_MS) {
          setPhase('walk');
          const walkElapsed = elapsed - FADE_IN_MS;
          const tNorm = walkElapsed / WALK_MS;
          // ease-in-out (cubic)
          const eased =
            tNorm < 0.5
              ? 4 * tNorm * tNorm * tNorm
              : 1 - Math.pow(-2 * tNorm + 2, 3) / 2;
          setProgress(eased);
        } else if (elapsed < FADE_IN_MS + WALK_MS + ARRIVE_MS) {
          setPhase('arrive');
          setProgress(1);
        } else if (elapsed < TOTAL_MS) {
          setPhase('fade-out');
        } else {
          onCompleteRef.current();
          return;
        }
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(waitForReady);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [
    open,
    fromLocationId,
    toLocationId,
    layout,
    fromNode,
    toNode,
    pathReady,
  ]);

  // Character position from progress + hidden path
  const characterPos = useMemo(() => {
    if (!pathRef.current || !pathReady) return null;
    try {
      const path = pathRef.current;
      const len = path.getTotalLength();
      if (len <= 0) return null;
      const lenAt = progress * len;
      const point = path.getPointAtLength(lenAt);
      const nextLenAt = Math.min(lenAt + 1, len);
      const next = path.getPointAtLength(nextLenAt);
      const angle =
        Math.atan2(next.y - point.y, next.x - point.x) * (180 / Math.PI);
      return { x: point.x, y: point.y, angle };
    } catch {
      return null;
    }
  }, [progress, pathReady]);

  // Footprint positions (computed once, as soon as the path is ready)
  const footprints = useMemo(() => {
    if (!pathRef.current || !pathReady) return [];
    try {
      const path = pathRef.current;
      const len = path.getTotalLength();
      if (len <= 0) return [];
      return FOOTPRINT_T_VALUES.map((tValue, i) => {
        const lenAt = tValue * len;
        const point = path.getPointAtLength(lenAt);
        const nextLenAt = Math.min(lenAt + 1, len);
        const next = path.getPointAtLength(nextLenAt);
        const baseAngle =
          Math.atan2(next.y - point.y, next.x - point.x) * (180 / Math.PI);
        return {
          x: point.x,
          y: point.y,
          // alternating left/right of the path (simulates the offset between shoes)
          angle: baseAngle + (i % 2 === 0 ? -15 : 15),
          tValue,
        };
      });
    } catch {
      return [];
    }
  }, [pathReady]);

  if (!open) return null;

  // Layout still loading — parchment background + spinner
  if (!layout) {
    return (
      <div
        role="dialog"
        aria-live="polite"
        className="fixed inset-0 z-50 flex items-center justify-center"
        style={{
          background:
            'radial-gradient(ellipse at center, #fbf4dc 0%, #f0e5c1 70%, #e8d9a4 100%)',
        }}
      >
        <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
      </div>
    );
  }

  // Source/dest node missing from the layout → silent close
  if (!fromNode || !toNode) return null;

  const overlayOpacity = phase === 'fade-out' ? 0 : 1;
  const showArrived = phase === 'arrive' || phase === 'fade-out';
  const labelOpacity = phase === 'fade-in' ? 0 : 1;

  return (
    <div
      role="dialog"
      aria-live="assertive"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center"
      style={{
        background:
          'radial-gradient(ellipse at center, #fbf4dc 0%, #f0e5c1 70%, #e8d9a4 100%)',
        opacity: overlayOpacity,
        transition: 'opacity 300ms ease-out',
      }}
      onClick={() => {
        if (canSkip) onCompleteRef.current();
      }}
    >
      <div
        className="absolute top-6 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-amber-900/85 text-amber-50 font-serif text-sm shadow-md"
        style={{
          opacity: labelOpacity,
          transition: 'opacity 300ms ease-out',
        }}
      >
        {t('adventure.game.travel.label', 'Reise')}
      </div>

      <div className="flex-1 flex items-center justify-center w-full overflow-hidden p-2">
        <AdventureMapCanvas
          nodes={layout.nodes}
          cells={layout.cells}
          seed={layout.seed}
          skeleton={skeleton}
          state={state}
          locale={locale}
          staticRoads
          hidePlayerPin
          className="max-w-[min(100%,calc((100dvh-80px)*9/13))]"
        >
          {/* Hidden path for getPointAtLength — no visible stroke,
              geometry carrier only. */}
          <svg
            className="absolute inset-0 w-full h-full"
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
            style={{ pointerEvents: 'none' }}
          >
            {pathData && (
              <path
                ref={setPathRef}
                d={pathData}
                fill="none"
                stroke="none"
              />
            )}
          </svg>

          {/* Footprints — fade in as soon as progress passes the respective t position */}
          {footprints.map((fp, i) => {
            const visible = progress >= fp.tValue;
            return (
              <div
                key={`fp-${i}`}
                className="absolute"
                style={{
                  left: `${(fp.x / MAP_W) * 100}%`,
                  top: `${(fp.y / MAP_H) * 100}%`,
                  transform: `translate(-50%, -50%) rotate(${fp.angle}deg)`,
                  opacity: visible ? 0.7 : 0,
                  transition: 'opacity 220ms ease-out',
                  zIndex: 25,
                  pointerEvents: 'none',
                }}
                aria-hidden="true"
              >
                <div
                  style={{
                    width: 10,
                    height: 5,
                    borderRadius: '50%',
                    background: '#3d2418',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.35)',
                  }}
                />
              </div>
            );
          })}

          {/* Animated player pin */}
          {characterPos && (
            <div
              className="absolute"
              style={{
                left: `${(characterPos.x / MAP_W) * 100}%`,
                top: `${(characterPos.y / MAP_H) * 100}%`,
                transform: 'translate(-50%, -100%)',
                zIndex: 40,
                pointerEvents: 'none',
              }}
              aria-label={t('adventure.game.travel.label', 'Reise')}
            >
              <MapPin
                className="text-violet-600"
                size={36}
                strokeWidth={2.5}
                fill="rgba(139,92,246,0.4)"
                style={{
                  filter:
                    'drop-shadow(0 3px 6px rgba(0,0,0,0.4)) drop-shadow(0 0 8px rgba(139,92,246,0.7))',
                }}
              />
            </div>
          )}
        </AdventureMapCanvas>
      </div>

      <div
        className="absolute bottom-12 left-1/2 -translate-x-1/2 px-5 py-2 rounded-full bg-violet-600 text-white font-serif text-base shadow-lg max-w-[80vw] text-center"
        style={{
          opacity: showArrived ? 1 : 0,
          transition: 'opacity 300ms ease-out',
        }}
      >
        {t('adventure.game.travel.arrived', 'Angekommen in {{location}}', {
          location: toName,
        })}
      </div>

      {canSkip && phase !== 'fade-out' && (
        <div
          className="absolute bottom-3 right-3 text-xs text-amber-900/60 font-serif italic"
          style={{ pointerEvents: 'none' }}
          aria-hidden="true"
        >
          {t('adventure.game.travel.tap_to_skip', 'Tippen zum Überspringen')}
        </div>
      )}
    </div>
  );
}
