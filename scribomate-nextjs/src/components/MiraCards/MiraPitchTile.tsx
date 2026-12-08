'use client';

/**
 * MiraPitchTile — single pitch tile in Tonight mode (S8 mock).
 *
 * Atelier layout:
 *   - MaterialSheet wrapper with subtle alternating tilt
 *   - Left: triptych of 3 mini-cards (hero/setting/conflict) tilted -6/0/+6
 *     — locked cards render as hatched silhouettes
 *   - Right: eyebrow row (age · duration · mood + status) + serif title
 *     + italic blurb (1-line clamp) + LockPills row + dotted footer
 *   - Footer: locked → "sammle noch X · Y" ("still collect X · Y") with a
 *             burgundy missing-card list,
 *             playable → InkLink "Erzählen ›" ("tell ›") + duration suffix
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { InkLink, MaterialSheet } from '@/design-system/atelier';
import { getCardById } from '@/lib/miraCards/loadCards';
import { MiraCardTile } from './MiraCardTile';

interface PitchTileData {
  id: string;
  ageRange: { min: number; max: number };
  durationMin: number;
  mood: string;
  requires: { hero: string; setting: string; conflict: string };
  playable: boolean;
  missingCardIds: string[];
  i18n: Record<'de' | 'en', { title: string; blurb: string }>;
}

interface MiraPitchTileProps {
  pitch: PitchTileData;
  locale?: 'de' | 'en';
  imageUrls: Map<string, string>;
  /** cardId → owned upgradeLevel lookup. Missing keys default to 0. */
  upgradeLevels?: Map<string, number>;
  /** Static rotation in degrees — caller passes alternating values for stack rhythm. */
  tilt?: number;
  onPlay?: () => void;
  isSubmitting?: boolean;
}

const STATUS_PLAYABLE_COLOR = '#1a534e';
const STATUS_LOCKED_COLOR = '#b54e2b';

function stripArticle(name: string): string {
  return name.replace(/^(Der|Die|Das|The|A|An)\s+/i, '');
}

export function MiraPitchTile({
  pitch,
  locale = 'de',
  imageUrls,
  upgradeLevels,
  tilt = 0,
  onPlay,
  isSubmitting,
}: MiraPitchTileProps) {
  const { t } = useTranslation();
  const i18n = pitch.i18n[locale];
  // Lock-pills list keeps natural reading order (hero / setting / conflict).
  const requiredIds = [pitch.requires.hero, pitch.requires.setting, pitch.requires.conflict];
  // Triptych stack puts hero centred (index 1, tilt 0) — setting & conflict fan out.
  const triptychIds = [pitch.requires.setting, pitch.requires.hero, pitch.requires.conflict];
  const ageLabel = t('miraCards.tonight.ageRangeLabel', {
    min: pitch.ageRange.min,
    max: pitch.ageRange.max,
  });
  const moodLabel = (pitch.mood || t('miraCards.tonight.moodFallback')).toUpperCase();

  return (
    <MaterialSheet tilt={tilt} withFold={false} className="px-3.5 py-3">
      <div className="flex gap-3 items-start">
        {/* Triptych — 3 mini-cards stacked with subtle fan (hero centred) */}
        <div className="relative flex-shrink-0" style={{ width: 56, height: 70 }}>
          {triptychIds.map((id, k) => {
            const card = getCardById(id);
            if (!card) return null;
            const owned = !pitch.missingCardIds.includes(id);
            return (
              <div
                key={id}
                style={{
                  position: 'absolute',
                  left: k * 7,
                  top: k * 4,
                  transform: `rotate(${[-6, 0, 6][k]}deg)`,
                  zIndex: k === 1 ? 2 : 1,
                  width: 38,
                  height: 54,
                }}
              >
                <MiraCardTile
                  card={card}
                  imageUrl={imageUrls.get(id)}
                  upgradeLevel={upgradeLevels?.get(id) ?? 0}
                  animationProfile="reduced"
                  size="xs"
                  showName={false}
                  locked={!owned}
                  locale={locale}
                  className="!w-full !h-full"
                />
              </div>
            );
          })}
        </div>

        {/* Right block */}
        <div className="flex-1 min-w-0">
          {/* Eyebrow row: meta-info left + status right */}
          <div className="flex items-baseline justify-between gap-2">
            <span
              className="font-sans font-bold uppercase text-text-secondary"
              style={{ fontSize: 8.5, letterSpacing: '0.22em' }}
            >
              {ageLabel} · {pitch.durationMin} MIN · {moodLabel}
            </span>
            <span
              className="font-sans font-bold uppercase flex-shrink-0"
              style={{
                fontSize: 8.5,
                letterSpacing: '0.22em',
                color: pitch.playable ? STATUS_PLAYABLE_COLOR : STATUS_LOCKED_COLOR,
              }}
            >
              {pitch.playable
                ? t('miraCards.tonight.statusPlayable')
                : t('miraCards.tonight.statusLocked')}
            </span>
          </div>

          {/* Title */}
          <div
            className="font-serif font-medium text-text-primary mt-0.5"
            style={{ fontSize: 14.5, lineHeight: 1.15 }}
          >
            {i18n.title}
          </div>

          {/* Blurb (1-line clamp) */}
          <div
            className="font-serif italic text-text-muted mt-0.5 overflow-hidden"
            style={{
              fontSize: 11,
              lineHeight: 1.3,
              display: '-webkit-box',
              WebkitLineClamp: 1,
              WebkitBoxOrient: 'vertical',
            }}
          >
            {i18n.blurb}
          </div>

          {/* Lock-pills row */}
          <div className="flex gap-1.5 mt-2 flex-wrap" data-tour="mira-lock-pills">
            {requiredIds.map((id) => {
              const card = getCardById(id);
              if (!card) return null;
              const owned = !pitch.missingCardIds.includes(id);
              const name = stripArticle(card.i18n[locale].name);
              return <LockPill key={id} ok={owned} name={name} />;
            })}
          </div>

          {/* Footer */}
          <div
            className="mt-2 pt-1.5 flex items-center justify-between gap-2"
            style={{ borderTop: '1px dotted rgba(146,130,141,.45)' }}
          >
            {pitch.playable ? (
              <InkLink size="sm" onClick={onPlay}>
                {isSubmitting ? '…' : t('miraCards.tonight.play')}
              </InkLink>
            ) : (
              <span
                className="font-serif italic text-text-muted"
                style={{ fontSize: 11, lineHeight: 1.3 }}
              >
                {t('miraCards.tonight.lockedHintPrefix')}{' '}
                <span style={{ color: STATUS_LOCKED_COLOR }}>
                  {pitch.missingCardIds
                    .map((id) => stripArticle(getCardById(id)?.i18n[locale].name ?? '?'))
                    .join(' · ')}
                </span>
              </span>
            )}
          </div>
        </div>
      </div>
    </MaterialSheet>
  );
}

// ── LockPill ────────────────────────────────────────────────────────────────
interface LockPillProps {
  ok: boolean;
  name: string;
}

function LockPill({ ok, name }: LockPillProps) {
  return (
    <span
      className="font-sans font-medium"
      style={{
        fontSize: 9,
        letterSpacing: '0.04em',
        padding: '1.5px 6px',
        borderRadius: 999,
        border: `0.8px solid ${ok ? 'rgba(26,83,78,.4)' : 'rgba(181,78,43,.4)'}`,
        color: ok ? STATUS_PLAYABLE_COLOR : STATUS_LOCKED_COLOR,
        background: ok ? 'rgba(220,247,237,.5)' : 'rgba(254,234,222,.45)',
        whiteSpace: 'nowrap',
      }}
    >
      {ok ? '✓' : '✗'} {name}
    </span>
  );
}
