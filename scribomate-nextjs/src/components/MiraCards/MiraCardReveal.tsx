'use client';

/**
 * MiraCardReveal — atelier-style card visual for the Pack-reveal stage (S4/S5).
 *
 * Layout (Mock 1:1):
 *   ┌─────────────────────┐
 *   │                     │  ← art area (top ~70% of card)
 *   │      image          │
 *   │                     │
 *   ├─────────────────────┤
 *   │ ARCHETYPE eyebrow   │  ← paper margin (cream)
 *   │ Card Name (serif)   │     - archetype: tiny caps, violet ink
 *   │                  Le.│     - name: medium serif, max 2 lines
 *   └─────────────────────┘     - rarity plaque (bottom-right, non-common)
 *
 * Rarity border colour scales with tier (common = subtle, legendary = gold).
 * Legendary cards get a static diagonal shimmer streak overlay.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils/cn';
import type { Card } from '@/lib/miraCards/loadCards';
import {
  UpgradeEffects,
  getFrameStyle,
  getKenBurnsClass,
  type UpgradeAnimationProfile,
} from './UpgradeEffects';

interface MiraCardRevealProps {
  card: Card;
  imageUrl?: string | null;
  locale?: 'de' | 'en';
  /** Static rotation. */
  tilt?: number;
  /** Outer width in px (default 165 — ~70% larger than MiraCardTile md). */
  width?: number;
  /** Upgrade level (0|1|2|3). Stacks gold/holo/living layers. */
  upgradeLevel?: number;
  /** Animation profile for the upgrade layers — full by default for hero displays. */
  animationProfile?: UpgradeAnimationProfile;
  /** Schaukasten-only: render the single layer for upgradeLevel without stacking. */
  isolatedUpgrade?: boolean;
  /**
   * When true (default), the card has the cream paper-margin at the bottom
   * with archetype + name and the rarity plaque. Set to false on the
   * card-detail page where the archetype + name appear separately under the
   * card and the Crystal-Gem takes over as the rarity signal.
   */
  showName?: boolean;
  /**
   * Overlay top-left — rendered OUTSIDE the card body, so it may protrude
   * past the corner (e.g. <CrystalGem /> on the detail page).
   */
  topLeftOverlay?: React.ReactNode;
  /**
   * Overlay top-right — rendered INSIDE the card body (clipped to the card
   * edge), e.g. <Stamp /> with the acquired date. Matches Mock S7 where the
   * postage stamp sits flat on the card surface.
   */
  topRightOverlay?: React.ReactNode;
  className?: string;
}

interface RarityBorder {
  color: string;
  width: number;
}

const RARITY_BORDER: Record<string, RarityBorder> = {
  common: { color: '#d8cdb6', width: 1 },
  magic: { color: '#4c1d95', width: 1.4 },
  epic: { color: '#a06a18', width: 1.6 },
  legendary: { color: '#caa14a', width: 1.8 },
};

export function MiraCardReveal({
  card,
  imageUrl,
  locale = 'de',
  tilt = 0,
  width = 165,
  upgradeLevel = 0,
  animationProfile = 'full',
  isolatedUpgrade = false,
  showName = true,
  topLeftOverlay,
  topRightOverlay,
  className,
}: MiraCardRevealProps) {
  const { t } = useTranslation();
  const i18n = card.i18n[locale];

  // 5:7 aspect ratio. Art occupies the top ~74% so the white paper-margin
  // at the bottom is ~20% shorter than the original 64/36 split.
  // When showName=false the art fills the full card height.
  const height = Math.round(width * (7 / 5));
  const artHeight = showName ? Math.round(height * 0.74) : height;
  const nameFontSize = width * 0.085;

  const rarBorder = RARITY_BORDER[card.rarity] ?? RARITY_BORDER.common!;
  const upgradeFrame = getFrameStyle(upgradeLevel, card.rarity, animationProfile, isolatedUpgrade);
  // Bitwise: ken-burns fires whenever the Living flag is set, regardless
  // of isolated vs stacked — the helper already does the bit check.
  const kenBurnsClass = getKenBurnsClass(upgradeLevel, animationProfile);

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        width,
        height,
        transform: tilt ? `rotate(${tilt}deg)` : undefined,
        // Outer wrapper: NOT clipped — overlays (Crystal-Gem, Stamp) may
        // protrude past the card edge. The card body itself clips internally.
      }}
    >
      {/* Card body — paper, border, shadow, clips art + plaque + shimmer.
          getFrameStyle overrides border + adds breath glow at level 3. */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: '#fdfbf7',
          border: `${rarBorder.width}px solid ${rarBorder.color}`,
          borderRadius: 2,
          boxShadow: '0 6px 12px -4px rgba(60,40,20,.28)',
          overflow: 'hidden',
          ...upgradeFrame,
        }}
      >
      {/* Art */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: artHeight,
          background: '#0d0e12',
          overflow: 'hidden',
        }}
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={i18n.name}
            // CORS load so the Service Worker sees the real HTTP status and
            // never caches a failed (400) load — see src/sw.ts Mira matcher.
            crossOrigin="anonymous"
            className={cn(kenBurnsClass)}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: card.archetype === 'setting' ? 'center 38%' : 'center 22%',
              display: 'block',
            }}
          />
        ) : (
          <div
            className="w-full h-full flex items-center justify-center text-white/60"
            style={{ fontSize: width * 0.4 }}
          >
            {card.symbol}
          </div>
        )}
      </div>

      {/* Paper margin: archetype eyebrow + card name (compact — fits ~60px) */}
      {showName && (
        <div style={{ padding: '4px 7px 3px' }}>
          <div
            className="font-sans font-bold uppercase text-violet-ink"
            style={{
              fontSize: nameFontSize * 0.62,
              letterSpacing: '0.24em',
              opacity: 0.78,
            }}
          >
            {t(`miraCards.archetypeLabel.${card.archetype}`)}
          </div>
          <div
            className="font-serif font-medium text-text-primary"
            style={{
              fontSize: nameFontSize,
              lineHeight: 1.1,
              letterSpacing: '-0.01em',
              marginTop: 1,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {i18n.name}
          </div>
        </div>
      )}

      {/* Rarity plaque bottom-right (non-common only, only when showName).
          With showName=false the Crystal-Gem overlay replaces this. */}
      {showName && card.rarity !== 'common' && (
        <div
          className="font-sans font-bold uppercase"
          style={{
            position: 'absolute',
            bottom: 4,
            right: 4,
            fontSize: nameFontSize * 0.5,
            letterSpacing: '0.22em',
            color: rarBorder.color,
            background: 'rgba(253,251,247,.85)',
            padding: '2px 5px',
            borderRadius: 1,
          }}
        >
          {t(`miraCards.rarity.${card.rarity}`)}
        </div>
      )}

      {/* Legendary baseline shimmer — static streak that exists even without
          an upgrade. Upgrade-driven animated shimmer comes via UpgradeEffects
          below and supersedes this when level >= 1. */}
      {card.rarity === 'legendary' && upgradeLevel < 1 && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -height * 0.4,
            left: -width * 0.4,
            right: -width * 0.4,
            bottom: -height * 0.4,
            background:
              'linear-gradient(120deg, transparent 38%, rgba(255,238,180,.55) 48%, rgba(255,255,220,.7) 50%, rgba(255,238,180,.55) 52%, transparent 62%)',
            pointerEvents: 'none',
            mixBlendMode: 'screen',
          }}
        />
      )}

      {/* Upgrade-driven layers: iridescence + twinkles (lvl 2). Gold-frame
          (lvl 1) and breath-glow (lvl 3) are applied to the body wrapper via
          getFrameStyle; ken-burns sits on the image element. */}
      <UpgradeEffects
        level={upgradeLevel}
        rarity={card.rarity}
        animationProfile={animationProfile}
        borderRadius={2}
        isolated={isolatedUpgrade}
      />

      {/* Top-right overlay sits INSIDE the card body, sticks out 6 px past
          the corner — overflow:hidden of the body clips it flush to the
          card edge (Mock: top:-6, right:-6 on the absolute wrapper). */}
      {topRightOverlay && (
        <div
          style={{
            position: 'absolute',
            top: -6,
            right: -6,
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          {topRightOverlay}
        </div>
      )}
      </div>

      {/* Top-left overlay sits OUTSIDE the card body — Crystal-Gem protrudes
          past the corner like a setting jewel pinned to the card. */}
      {topLeftOverlay && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            transform: 'translate(-30%, -30%)',
            pointerEvents: 'none',
            zIndex: 3,
          }}
        >
          {topLeftOverlay}
        </div>
      )}
    </div>
  );
}
