'use client';

/**
 * Mira Cards Deck page — specimen-drawer view (S6 mock).
 *
 * Layout:
 *   - Header: SAMMLUNG·KARTOTHEK eyebrow + "N Karten — M gesammelt" + DustCount
 *   - Filter row: ALLE + 6 archetype filter chips with owned/total counts
 *   - MiraDeckGrid: sections per archetype with subtitles, 5-col layout,
 *     hatched empties, Mock-silhouette for locked cards
 *   - Right-aligned footer link: "Geschichte ›" → /mira-cards/tonight
 *
 * Tapping a filter chip narrows the drawer to that single archetype.
 */

import React, { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { ScreenLayout } from '@/components/layout';
import { InkLink } from '@/design-system/atelier';
import { useMiraState } from '@/lib/hooks/mira/useMiraState';
import { useMiraCardImages } from '@/lib/hooks/mira/useMiraCardImages';
import { MiraDeckGrid } from '@/components/MiraCards/MiraDeckGrid';
import { getAllCards, type CardArchetype } from '@/lib/miraCards/loadCards';

type FilterValue = 'all' | CardArchetype;

const ARCHETYPE_ORDER: CardArchetype[] = [
  'hero',
  'setting',
  'conflict',
  'object',
  'virtue',
];

function DeckContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const incomingBookId = searchParams?.get('bookId') ?? null;
  const bookIdQuery = incomingBookId ? `?bookId=${incomingBookId}` : '';
  const { t, i18n } = useTranslation();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as 'de' | 'en';
  const { state, isLoading, error, refetch } = useMiraState();
  const { imageUrls } = useMiraCardImages();
  const [activeFilter, setActiveFilter] = useState<FilterValue>('all');

  const totalCards = getAllCards().length;

  // Per-archetype owned/total counts for the filter row.
  const archetypeStats = useMemo(() => {
    const ownedSet = new Set((state?.deck ?? []).map((d) => d.cardId));
    const stats: Record<CardArchetype, { owned: number; total: number }> = {
      hero: { owned: 0, total: 0 },
      setting: { owned: 0, total: 0 },
      conflict: { owned: 0, total: 0 },
      object: { owned: 0, total: 0 },
      virtue: { owned: 0, total: 0 },
    };
    for (const card of getAllCards()) {
      stats[card.archetype].total += 1;
      if (ownedSet.has(card.id)) stats[card.archetype].owned += 1;
    }
    return stats;
  }, [state?.deck]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-text-muted" />
      </div>
    );
  }
  if (error || !state) {
    return (
      <div className="mx-auto max-w-[480px] px-5 py-10 text-center">
        <p className="font-serif italic text-text-secondary mb-4">{t('miraCards.errors.loadFailed')}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="font-serif italic text-violet-ink border-b-[1.5px] border-violet-ink"
        >
          {t('miraCards.errors.tryAgain')}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[480px] px-5 py-6">
      {/* HEADER */}
      <div className="mb-3">
        <div
          className="font-sans font-bold uppercase text-violet-ink"
          style={{ fontSize: 10, letterSpacing: '0.26em' }}
        >
          {t('miraCards.deck.specimenEyebrow')}
        </div>
        <div className="flex items-baseline justify-between mt-0.5">
          <div
            className="font-serif font-medium text-text-primary"
            style={{ fontSize: 22, lineHeight: 1.04, letterSpacing: '-0.02em' }}
          >
            {t('miraCards.deck.totalLabel', { total: totalCards })}{' '}
            <span className="font-serif italic text-text-secondary" style={{ fontSize: 14 }}>
              {t('miraCards.deck.collectedSuffix', { owned: state.deckCount })}
            </span>
          </div>
          <span
            className="font-serif italic font-semibold text-violet-ink inline-flex items-baseline gap-1"
            style={{ fontSize: 14, lineHeight: 1 }}
          >
            <span style={{ color: '#caa14a' }}>✦</span>
            {state.miraDust}
          </span>
        </div>

        {/* FILTER ROW */}
        <div className="flex flex-wrap gap-x-3 gap-y-1.5 mt-2.5">
          <FilterChip
            active={activeFilter === 'all'}
            label={t('miraCards.deck.filterAllShort', { count: totalCards })}
            onClick={() => setActiveFilter('all')}
          />
          {ARCHETYPE_ORDER.map((a) => (
            <FilterChip
              key={a}
              active={activeFilter === a}
              label={t('miraCards.deck.filterArchetypeShort', {
                label: t(`miraCards.archetypeLabel.${a}`),
                owned: archetypeStats[a].owned,
                total: archetypeStats[a].total,
              })}
              onClick={() => setActiveFilter(a)}
            />
          ))}
        </div>
      </div>

      {/* SPECIMEN DRAWER */}
      <div className="mt-3">
        <MiraDeckGrid
          ownedCards={state.deck}
          imageUrls={imageUrls}
          locale={locale}
          activeFilter={activeFilter}
          onCardClick={(card) => router.push(`/mira-cards/deck/${card.id}${bookIdQuery}`)}
        />
      </div>

      {/* Right-aligned footer */}
      <div className="mt-8 flex justify-end">
        <InkLink size="lg" onClick={() => router.push(`/mira-cards/tonight${bookIdQuery}`)}>
          {t('miraCards.deck.footerCta')}
        </InkLink>
      </div>
    </div>
  );
}

// ── Filter chip — uppercase tracked sans, active gets violet bottom border ──
interface FilterChipProps {
  active: boolean;
  label: string;
  onClick: () => void;
}

function FilterChip({ active, label, onClick }: FilterChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'font-sans font-bold uppercase pb-[1.5px] transition-colors',
        active ? 'text-violet-ink' : 'text-text-muted hover:text-text-secondary',
      )}
      style={{
        fontSize: 8.5,
        letterSpacing: '0.22em',
        borderBottom: active ? '1.4px solid var(--color-violet-ink)' : '1px solid transparent',
      }}
    >
      {label}
    </button>
  );
}

export default function MiraDeckPage() {
  return (
    <ScreenLayout withFooter={false} scrollable>
      <Suspense
        fallback={
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        }
      >
        <DeckContent />
      </Suspense>
    </ScreenLayout>
  );
}
