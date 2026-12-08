'use client';

/**
 * MiraDeckGrid — specimen-drawer view of all cards grouped by archetype.
 *
 * Each archetype section has a dotted-divider header with eyebrow + count +
 * italic subtitle ("wer die Geschichte trägt", "who carries the story"), followed by a 5-column grid
 * of xs cards. Locked cards render as Mock-style silhouettes. Unfilled grid
 * slots in the last row are padded with hatched empties so the row closes
 * cleanly.
 *
 * `activeFilter` controls which sections render. 'all' → all six archetypes
 * in order. A specific archetype → only that section.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { getAllCards, type Card, type CardArchetype } from '@/lib/miraCards/loadCards';
import { MiraCardTile } from './MiraCardTile';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { useIsRouteCached } from '@/lib/hooks/pwa/useIsRouteCached';
import { useToast } from '@/lib/hooks/useToast';
import { usePwaT } from '@/lib/i18n/pwaFallback';

interface MiraDeckGridProps {
  ownedCards: Array<{ cardId: string; upgradeLevel: number }>;
  imageUrls: Map<string, string>;
  locale?: 'de' | 'en';
  activeFilter?: CardArchetype | 'all';
  onCardClick?: (card: Card) => void;
}

const ARCHETYPE_ORDER: CardArchetype[] = [
  'hero',
  'setting',
  'conflict',
  'object',
  'virtue',
];

const COLS = 5;

export function MiraDeckGrid({
  ownedCards,
  imageUrls,
  locale = 'de',
  activeFilter = 'all',
  onCardClick,
}: MiraDeckGridProps) {
  const { t } = useTranslation();
  const ownedMap = new Map(ownedCards.map((o) => [o.cardId, o.upgradeLevel]));

  const cardsByArchetype = getAllCards().reduce<Record<CardArchetype, Card[]>>(
    (acc, c) => {
      acc[c.archetype].push(c);
      return acc;
    },
    { hero: [], setting: [], conflict: [], object: [], virtue: [] },
  );

  const visibleArchetypes =
    activeFilter === 'all'
      ? ARCHETYPE_ORDER
      : ARCHETYPE_ORDER.filter((a) => a === activeFilter);

  return (
    <div className="flex flex-col gap-4">
      {visibleArchetypes.map((archetype) => {
        const cards = cardsByArchetype[archetype];
        const ownedCount = cards.filter((c) => ownedMap.has(c.id)).length;
        const fillCount = (COLS - (cards.length % COLS)) % COLS;
        return (
          <section key={archetype}>
            {/* Section header — eyebrow + subtitle, dotted-divider below */}
            <div
              className="flex items-baseline justify-between pb-1 mb-2"
              style={{ borderBottom: '1px dotted rgba(146,130,141,.55)' }}
            >
              <div
                className="font-sans font-bold uppercase text-violet-ink"
                style={{ fontSize: 10, letterSpacing: '0.26em' }}
              >
                {t(`miraCards.archetypeLabel.${archetype}`)}{' '}
                <span className="text-text-muted">
                  · {t('miraCards.deck.sectionCount', { owned: ownedCount, total: cards.length })}
                </span>
              </div>
              <span
                className="font-serif italic text-text-muted"
                style={{ fontSize: 10.5 }}
              >
                {t(`miraCards.deck.subtitles.${archetype}`)}
              </span>
            </div>

            {/* Card grid — 5 cols, locked → silhouette, padding empties.
                `!w-full` overrides MiraCardTile's fixed xs width so cards
                stretch to fill each 1fr column — matching the empty slots. */}
            <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
              {cards.map((card) => {
                const owned = ownedMap.has(card.id);
                return (
                  <MiraDeckCardSlot
                    key={card.id}
                    card={card}
                    imageUrl={imageUrls.get(card.id)}
                    upgradeLevel={ownedMap.get(card.id) ?? 0}
                    owned={owned}
                    locale={locale}
                    onCardClick={onCardClick}
                  />
                );
              })}
              {Array.from({ length: fillCount }).map((_, i) => (
                <div
                  key={`fill-${i}`}
                  aria-hidden="true"
                  className="rounded-[2px]"
                  style={{
                    background:
                      'repeating-linear-gradient(135deg, transparent 0 4px, rgba(76,29,149,.07) 4px 5px)',
                    border: '1px dashed rgba(146,130,141,.4)',
                    aspectRatio: '5 / 7',
                  }}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

interface MiraDeckCardSlotProps {
  card: Card;
  imageUrl: string | undefined;
  upgradeLevel: number;
  owned: boolean;
  locale: 'de' | 'en';
  onCardClick?: (card: Card) => void;
}

/**
 * Per-tile slot — owns the offline-cache probe so the rules-of-hooks rule
 * stays happy inside the parent's `.map()`. Owned cards are gated by
 * `useIsRouteCached`: when offline + the detail page hasn't been visited
 * yet, the tile renders in `offlineDisabled` state (red CloudOff badge +
 * opacity-50) and clicks fire a toast instead of navigating.
 */
function MiraDeckCardSlot({
  card,
  imageUrl,
  upgradeLevel,
  owned,
  locale,
  onCardClick,
}: MiraDeckCardSlotProps) {
  const { isOnline } = useOnlineStatus();
  const detailHref = `/mira-cards/deck/${card.id}`;
  // Only probe when offline — online links are always live.
  const { isCached } = useIsRouteCached(!isOnline && owned ? detailHref : null);
  const t = usePwaT();
  const toast = useToast();

  const offlineDisabled = owned && !isOnline && !isCached;
  const tooltip = offlineDisabled ? t('pwa.offline.disabled.cardNotCached') : undefined;

  const handleClick = owned && onCardClick
    ? () => {
        if (offlineDisabled) {
          toast.warning(t('pwa.offline.disabled.cardNotCached'));
          return;
        }
        onCardClick(card);
      }
    : undefined;

  return (
    <MiraCardTile
      card={card}
      imageUrl={imageUrl}
      upgradeLevel={upgradeLevel}
      locked={!owned}
      offlineDisabled={offlineDisabled}
      size="xs"
      showName={false}
      locale={locale}
      onClick={handleClick}
      title={tooltip}
      className="!w-full"
    />
  );
}
