'use client';

/**
 * MiraCardTile — single Mira card visual.
 *
 * Renders the card image (signed URL from Storage) with rarity-coloured ring
 * + tone-coloured background fallback. Locked-state shows a diagonal-stripe
 * pattern + "?" placeholder.
 *
 * Upgrade overlays (level 1/2/3) come from <UpgradeEffects /> + the
 * getFrameStyle/getKenBurnsClass helpers — stacked according to upgradeLevel.
 */

import React from 'react';
import { CloudOff } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import type { Card, CardRarity } from '@/lib/miraCards/loadCards';
import {
  UpgradeEffects,
  getFrameStyle,
  getKenBurnsClass,
  type UpgradeAnimationProfile,
} from './UpgradeEffects';
import { UPGRADE_GOLD } from '@/lib/miraCards/algorithm';

interface MiraCardTileProps {
  card: Card;
  imageUrl?: string | null;
  upgradeLevel?: number;
  /** Tunes animation cost per surface — 'reduced' is safe default for dense grids. */
  animationProfile?: UpgradeAnimationProfile;
  locked?: boolean;
  /**
   * User owns the card but the detail page hasn't been cached yet AND
   * we're offline → render with reduced opacity + red CloudOff badge,
   * `onClick` still fires (parent decides whether to navigate or show
   * a toast). Mirrors the bookcard offline-disabled visual.
   */
  offlineDisabled?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Adds a slight rotation. Useful for fanned/scattered teaser layouts. */
  tilt?: number;
  /** Show the card name plate underneath. Default true; pass false for compact teasers. */
  showName?: boolean;
  locale?: 'de' | 'en';
  onClick?: () => void;
  className?: string;
  /** Tooltip rendered via `title` attribute. Set by the parent for offline-disabled state. */
  title?: string;
}

const RARITY_RING: Record<CardRarity, string> = {
  common: '',
  magic: 'ring-2 ring-violet-500/60',
  epic: 'ring-2 ring-orange-500/70',
  legendary: 'ring-2 ring-amber-400 shadow-[0_0_22px_-2px_rgba(245,158,11,0.6)]',
};

const TONE_BG: Record<string, string> = {
  red: 'bg-gradient-to-br from-red-700 to-red-900',
  amber: 'bg-gradient-to-br from-amber-700 to-amber-900',
  cyan: 'bg-gradient-to-br from-cyan-700 to-cyan-900',
  orange: 'bg-gradient-to-br from-orange-700 to-orange-900',
  violet: 'bg-gradient-to-br from-violet-700 to-violet-900',
  green: 'bg-gradient-to-br from-green-700 to-green-900',
  mint: 'bg-gradient-to-br from-emerald-700 to-emerald-900',
};

const SIZE_CLASS: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'w-12 aspect-[5/7]',
  sm: 'w-16 aspect-[5/7]',
  md: 'w-24 aspect-[5/7]',
  lg: 'w-40 aspect-[5/7]',
};

export function MiraCardTile({
  card,
  imageUrl,
  upgradeLevel = 0,
  animationProfile = 'reduced',
  locked = false,
  offlineDisabled = false,
  size = 'md',
  tilt,
  showName = true,
  locale = 'de',
  onClick,
  className,
  title,
}: MiraCardTileProps) {
  const i18n = card.i18n[locale];

  const tiltStyle = tilt ? { transform: `rotate(${tilt}deg)` } : undefined;

  if (locked) {
    // Mock-style silhouette: hatched cream lines (135°), dashed border, large
    // serif italic "?" centred. Mirrors the atelier specimen-drawer look.
    return (
      <div
        style={{
          ...tiltStyle,
          background:
            'repeating-linear-gradient(135deg, #f5f0e3 0 4px, #ece4d0 4px 5px)',
        }}
        className={cn(
          SIZE_CLASS[size],
          'relative rounded-[2px] overflow-hidden',
          'border border-dashed border-text-muted/60',
          'flex items-center justify-center',
          className,
        )}
      >
        <span
          className="font-serif italic text-text-muted/70"
          style={{ fontSize: size === 'xs' ? 28 : size === 'sm' ? 36 : size === 'md' ? 48 : 64 }}
        >
          ?
        </span>
      </div>
    );
  }

  const Component = onClick ? 'button' : 'div';
  const frameStyle = getFrameStyle(upgradeLevel, card.rarity, animationProfile);
  const kenBurnsClass = getKenBurnsClass(upgradeLevel, animationProfile);

  return (
    <Component
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      style={{ ...tiltStyle, ...frameStyle }}
      title={title}
      aria-disabled={offlineDisabled || undefined}
      className={cn(
        SIZE_CLASS[size],
        'relative rounded-lg overflow-hidden text-left',
        TONE_BG[card.tone] ?? 'bg-slate-700',
        // Native ring shows unless the Gold flag is set — Gold replaces the
        // ring with the champagne border-color from getFrameStyle.
        (upgradeLevel & UPGRADE_GOLD) === 0 && RARITY_RING[card.rarity],
        (upgradeLevel & UPGRADE_GOLD) !== 0 && 'border-solid',
        onClick && !offlineDisabled && 'cursor-pointer transition-transform hover:scale-[1.02]',
        offlineDisabled && 'opacity-50 cursor-not-allowed',
        className,
      )}
      aria-label={i18n.name}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt={i18n.name}
          draggable={false}
          // CORS load so the Service Worker sees the real HTTP status and
          // never caches a failed (400) load — see src/sw.ts Mira matcher.
          crossOrigin="anonymous"
          className={cn('absolute inset-0 w-full h-full object-cover', kenBurnsClass)}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-white/60 text-4xl">
          {card.symbol}
        </div>
      )}

      <UpgradeEffects
        level={upgradeLevel}
        rarity={card.rarity}
        animationProfile={animationProfile}
        borderRadius={8}
      />

      {offlineDisabled && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-1 right-1 z-20 inline-flex items-center justify-center rounded-full',
            'bg-red-500/15 text-red-600 dark:text-red-400',
            size === 'xs' ? 'w-4 h-4' : size === 'sm' ? 'w-5 h-5' : 'w-6 h-6',
          )}
        >
          <CloudOff
            className={
              size === 'xs' ? 'w-2.5 h-2.5' : size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'
            }
          />
        </span>
      )}

      {showName && (
        <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/70 to-transparent z-10">
          <div className="text-white text-xs font-serif font-semibold leading-tight">{i18n.name}</div>
        </div>
      )}
    </Component>
  );
}
