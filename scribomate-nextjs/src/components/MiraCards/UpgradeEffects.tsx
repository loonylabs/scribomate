'use client';

/**
 * UpgradeEffects — visual upgrade layers for Mira cards.
 *
 * Reads `level` as a bitmask (Gold=1, Holo=2, Living=4) and renders
 * the matching overlays on top of the parent. Parent MUST be
 * `position: relative` and `overflow: hidden`.
 *
 * Each flag is independent — the user buys Gold/Holo/Living in any
 * combination, no ordering enforced. A card with level=5 has Gold+Living
 * but no Holo; level=6 = Holo+Living without Gold; etc.
 *
 * Isolated mode (`isolated = true`) — used by the Schaukasten preview
 * cells. Renders only the single flag passed as `level`, so the Holo
 * cell shows only the holo layer and not the cumulative bundle.
 *
 * `animationProfile` lets callers tune cost on dense grids:
 *   - 'full':    all animations active
 *   - 'reduced': static gold/holo, no twinkle/ken-burns
 *   - 'static':  no animations at all (preview / SSR / a11y fallback)
 */

import React, { useMemo } from 'react';
import type { CardRarity } from '@/lib/miraCards/loadCards';
import { UPGRADE_GOLD, UPGRADE_HOLO, UPGRADE_LIVING } from '@/lib/miraCards/algorithm';

export type UpgradeAnimationProfile = 'full' | 'reduced' | 'static';

interface UpgradeEffectsProps {
  level: number;
  rarity: CardRarity;
  animationProfile?: UpgradeAnimationProfile;
  /** Border-radius of the parent body. Overlays match it so corners stay clean. */
  borderRadius?: number;
  /** When true, render only the single layer for `level`, no stacking. */
  isolated?: boolean;
}

const BREATH_COLOR: Record<CardRarity, string> = {
  common: 'rgba(196,184,162,.55)',
  magic: 'rgba(168,124,232,.65)',
  epic: 'rgba(212,141,46,.65)',
  legendary: 'rgba(245,200,90,.75)',
};

const FRAME_COLOR: Record<CardRarity, string> = {
  common: '#caa14a',
  magic: '#caa14a',
  epic: '#caa14a',
  legendary: '#e8c468',
};

/**
 * Style for the outer card wrapper — champagne-gold frame (Gold flag) +
 * breath-glow animation (Living flag). In isolated mode (Schaukasten),
 * `level` is the single flag for that preview cell.
 */
export function getFrameStyle(
  level: number,
  rarity: CardRarity,
  profile: UpgradeAnimationProfile = 'full',
  _isolated = false,
): React.CSSProperties {
  const hasGold = (level & UPGRADE_GOLD) !== 0;
  const hasLiving = (level & UPGRADE_LIVING) !== 0;
  const showBreath = hasLiving && profile === 'full';
  if (!hasGold && !showBreath) return {};
  const style: React.CSSProperties = {};
  if (hasGold) {
    style.borderColor = FRAME_COLOR[rarity];
    style.borderWidth = 2;
  }
  if (showBreath) {
    style.animation = 'miraBreath 3.4s ease-in-out infinite';
    style['--mira-breath-color' as keyof React.CSSProperties] = BREATH_COLOR[rarity] as never;
  }
  return style;
}

/**
 * className suffix for the image element — applies ken-burns when the
 * Living flag is set. Returns an empty string otherwise so callers can
 * `cn()` it without guards.
 */
export function getKenBurnsClass(level: number, profile: UpgradeAnimationProfile = 'full'): string {
  if ((level & UPGRADE_LIVING) === 0 || profile !== 'full') return '';
  return 'mira-ken-burns';
}

export function UpgradeEffects({
  level,
  rarity,
  animationProfile = 'full',
  borderRadius = 2,
  isolated = false,
}: UpgradeEffectsProps) {
  // Pre-randomise spark positions once per mount — deterministic per session,
  // jittery across cards so they don't all twinkle in lockstep.
  const sparks = useMemo(() => buildSparks(rarity), [rarity]);

  if (level < 1) return null;

  // Stacked: holo/twinkle shows for any level >= 2.
  // Isolated: holo/twinkle shows ONLY when level === 2 (level 1 = pure gold,
  // level 3 = pure living, no holo bleed into either neighbour).
  const showHolo = isolated ? level === 2 : level >= 2;
  const showHoloAnimation = showHolo && animationProfile === 'full';
  const showTwinkles = showHolo && animationProfile !== 'static';
  const showTwinkleAnimation = showHolo && animationProfile === 'full';

  return (
    <>
      {/* HOLO — iridescent foil on the artwork area only.
          mix-blend-mode 'overlay' lets the colours interact with the
          underlying image so dark areas stay dark and lights tint. */}
      {showHolo && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: 'linear-gradient(125deg, rgba(255,170,255,0.32) 0%, rgba(170,200,255,0.32) 25%, rgba(170,255,220,0.28) 50%, rgba(255,225,170,0.32) 75%, rgba(255,170,210,0.32) 100%)',
            mixBlendMode: 'overlay',
            borderRadius,
            animation: showHoloAnimation ? 'miraHoloShift 8s ease-in-out infinite' : undefined,
            zIndex: 1,
          }}
        />
      )}

      {/* TWINKLE SPARKS — 6 small white 4-point stars scattered across
          the surface, each on a slightly different phase-offset cycle. */}
      {showTwinkles && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 3,
          }}
        >
          {sparks.map((s, i) => (
            <span
              key={i}
              style={{
                position: 'absolute',
                left: `${s.x}%`,
                top: `${s.y}%`,
                width: s.size,
                height: s.size,
                marginLeft: -s.size / 2,
                marginTop: -s.size / 2,
                background: 'radial-gradient(circle, rgba(255,255,240,1) 0%, rgba(255,230,180,.7) 50%, transparent 70%)',
                opacity: showTwinkleAnimation ? 0 : 0.55,
                animation: showTwinkleAnimation
                  ? `miraTwinkle ${s.duration}s ease-in-out infinite`
                  : undefined,
                animationDelay: `${s.delay}s`,
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}

interface Spark {
  x: number;
  y: number;
  size: number;
  duration: number;
  delay: number;
}

function buildSparks(rarity: CardRarity): Spark[] {
  // Six sparks — deterministic positions seeded loosely on rarity so
  // legendary cards get a different scatter from epic etc.
  const seed = rarity.charCodeAt(0);
  const positions: Array<[number, number]> = [
    [18, 22], [72, 18], [42, 38], [85, 55], [22, 68], [62, 78],
  ];
  return positions.map(([x, y], i) => ({
    x: x + ((seed + i * 7) % 9) - 4,
    y: y + ((seed + i * 11) % 9) - 4,
    size: 8 + (i % 3) * 2,
    duration: 2.2 + (i % 4) * 0.4,
    delay: i * 0.45,
  }));
}
