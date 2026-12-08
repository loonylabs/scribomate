'use client';

/**
 * MiraBuilderSlot — vertical slot card in the Story-Builder (S9 mock).
 *
 * Renders an atelier MaterialSheet with:
 *   - Left: a Mira card (when filled) or a hatched silhouette (when empty)
 *   - Right: archetype eyebrow + card name (or "noch leer", "still empty")
 *           + whisper/hint + dotted footer with a "wählen/tauschen"
 *           ("choose/swap") link and a "würfeln" ("roll") link
 *
 * Tapping the card image OR the choose/swap link triggers `onPick`,
 * which opens the CardPicker modal. Tapping roll triggers a random pick
 * from the user's owned cards of the same archetype.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { MaterialSheet, InkLink } from '@/design-system/atelier';
import { MiraCardReveal } from './MiraCardReveal';
import type { Card, CardArchetype } from '@/lib/miraCards/loadCards';

interface MiraBuilderSlotProps {
  archetype: CardArchetype;
  card: Card | null;
  imageUrl?: string | null;
  /** Upgrade level for the selected card, surfaces gold/holo/living layers. */
  upgradeLevel?: number;
  locale?: 'de' | 'en';
  shaking?: boolean;
  onPick: () => void;
  onRoll: () => void;
}

export function MiraBuilderSlot({
  archetype,
  card,
  imageUrl,
  upgradeLevel = 0,
  locale = 'de',
  shaking = false,
  onPick,
  onRoll,
}: MiraBuilderSlotProps) {
  const { t } = useTranslation();
  const isEmpty = card === null;
  const cardName = card ? card.i18n[locale].name : null;
  const cardWhisper = card ? card.i18n[locale].whisper : null;

  return (
    <MaterialSheet tilt={isEmpty ? 0.4 : -0.3} withFold={false} className="px-3.5 py-3">
      <div className="flex gap-3 items-center">
        {/* Card or empty silhouette */}
        <button
          type="button"
          onClick={onPick}
          className="flex-shrink-0 block hover:opacity-80 transition-opacity"
          aria-label={isEmpty ? t('miraCards.builder.actionSelect') : t('miraCards.builder.actionSwap')}
          style={{
            animation: shaking ? 'miraSlotShake 0.38s ease-out' : undefined,
            transformOrigin: 'center center',
          }}
        >
          {card ? (
            <MiraCardReveal
              card={card}
              imageUrl={imageUrl}
              locale={locale}
              width={88}
              upgradeLevel={upgradeLevel}
              animationProfile="reduced"
              showName={false}
              tilt={-2}
            />
          ) : (
            <div
              className="rounded-[2px] flex items-center justify-center"
              style={{
                width: 88,
                height: Math.round(88 * (7 / 5)),
                background:
                  'repeating-linear-gradient(135deg, transparent 0 5px, rgba(76,29,149,.10) 5px 6px)',
                border: '1px dashed var(--color-violet-ink)',
                color: 'var(--color-violet-ink)',
                fontFamily: 'Lora, serif',
                fontStyle: 'italic',
                fontWeight: 500,
                fontSize: 28,
              }}
            >
              ?
            </div>
          )}
        </button>

        {/* Right block */}
        <div className="flex-1 min-w-0">
          <div
            className="font-sans font-bold uppercase text-violet-ink"
            style={{ fontSize: 10, letterSpacing: '0.26em' }}
          >
            {t(`miraCards.archetypeLabel.${archetype}`)}
          </div>
          <div
            className="font-serif font-medium text-text-primary mt-1"
            style={{ fontSize: 16.5, lineHeight: 1.1 }}
          >
            {cardName ?? (
              <span className="italic text-text-muted">
                {t('miraCards.builder.slotEmpty')}
              </span>
            )}
          </div>
          <div
            className="font-serif italic text-text-muted mt-1 overflow-hidden"
            style={{
              fontSize: 11,
              lineHeight: 1.3,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
            }}
          >
            {cardWhisper ? `„${cardWhisper}"` : t(`miraCards.builder.slotHints.${archetype}`)}
          </div>

          {/* Dotted-divider footer */}
          <div
            className="mt-2 pt-1.5 flex items-center gap-3.5"
            style={{ borderTop: '1px dotted rgba(146,130,141,.45)' }}
          >
            <InkLink size="sm" onClick={onPick}>
              {isEmpty
                ? t('miraCards.builder.actionSelect')
                : t('miraCards.builder.actionSwap')}
            </InkLink>
            <span style={{ width: 1, height: 12, background: 'var(--color-border)' }} />
            <button
              type="button"
              onClick={onRoll}
              className="inline-flex items-center gap-1.5 font-serif italic text-violet-ink border-b-[1.5px] border-violet-ink pb-[1px] hover:opacity-80 transition-opacity"
              style={{ fontSize: 13 }}
            >
              <DiceGlyph size={13} />
              {t('miraCards.builder.actionRoll')}
            </button>
          </div>
        </div>
      </div>
    </MaterialSheet>
  );
}

// ── MiraBuilderOptionalSlot ──────────────────────────────────────────────────
interface MiraBuilderOptionalSlotProps {
  archetype: 'object' | 'virtue';
  card: Card | null;
  locale?: 'de' | 'en';
  onPick: () => void;
  onRoll: () => void;
}

export function MiraBuilderOptionalSlot({
  archetype,
  card,
  locale = 'de',
  onPick,
  onRoll,
}: MiraBuilderOptionalSlotProps) {
  const { t } = useTranslation();
  const filled = card !== null;
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex-1 h-9 flex items-center justify-between px-3 hover:opacity-80 transition-opacity"
      style={{
        background: filled ? 'rgba(253,251,247,.7)' : 'rgba(253,251,247,.4)',
        border: filled
          ? '0.8px solid var(--color-border)'
          : '0.8px dashed var(--color-text-muted)',
        borderRadius: 2,
      }}
    >
      <span
        className={
          filled
            ? 'font-serif italic text-text-primary'
            : 'font-sans font-bold uppercase text-text-muted'
        }
        style={
          filled
            ? { fontSize: 12 }
            : { fontSize: 8.5, letterSpacing: '0.22em' }
        }
      >
        {filled
          ? card.i18n[locale].name
          : t(`miraCards.builder.addSlotLabel.${archetype}`)}
      </span>
      <span
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          onRoll();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onRoll();
          }
        }}
        className="text-violet-ink hover:opacity-70"
        aria-label={t('miraCards.builder.actionRoll')}
      >
        <DiceGlyph size={11} />
      </span>
    </button>
  );
}

// ── DiceGlyph — shared small icon for "würfeln" (roll) actions ───────────────
export function DiceGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" transform="rotate(-6 8 8)" />
      <circle cx="6" cy="6" r="0.9" fill="currentColor" />
      <circle cx="11" cy="6" r="0.9" fill="currentColor" />
      <circle cx="8" cy="8.5" r="0.9" fill="currentColor" />
      <circle cx="5" cy="11" r="0.9" fill="currentColor" />
      <circle cx="11" cy="11" r="0.9" fill="currentColor" />
    </svg>
  );
}
