'use client';

/**
 * Mira Cards Hub page.
 *
 * Two branches (matches mocks S2 + S2a):
 *   - packWaitingToday → big "Päckchen wartet" ("pack is waiting") hero + closed
 *                        Envelope + "Siegel brechen" ("break the seal")
 *   - packOpenedToday  → "Heute Morgen geöffnet" ("opened this morning") hero +
 *                        EnvelopeOpened + "Heutige Karten" ("today's cards")
 *
 * Below the hero: "Sammlung" (collection) teaser (4 xs cards, with "NEU" (new)
 * stickers on freshly opened cards in S2a), "Zauberstaub" (magic dust) counter,
 * and two mode tiles (Tonight with a fanned triptych, Builder with a 3-slot
 * silhouette).
 *
 * First-visit fallback: MiraWelcomeSheet (deck-count 0).
 */

import React, { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';
import {
  MaterialSheet,
  AtelierEyebrow,
  InkLink,
  Envelope,
  EnvelopeOpened,
} from '@/design-system/atelier';
import { Loader2 } from 'lucide-react';
import { useMiraState } from '@/lib/hooks/mira/useMiraState';
import { useMiraCardImages } from '@/lib/hooks/mira/useMiraCardImages';
import { MiraWelcomeSheet } from '@/components/MiraCards/MiraWelcomeSheet';
import { MiraCardTile } from '@/components/MiraCards/MiraCardTile';
import { getCardById, getAllCards, type Card } from '@/lib/miraCards/loadCards';

const TOTAL_CARDS = getAllCards().length;
const SAMMLUNG_TILTS = [-2, 1, -1, 2];

function MiraHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const incomingBookId = searchParams?.get('bookId') ?? null;
  const bookIdQuery = incomingBookId ? `?bookId=${incomingBookId}` : '';
  const { t, i18n } = useTranslation();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as 'de' | 'en';
  const { state, isLoading, error, refetch } = useMiraState();
  const { imageUrls } = useMiraCardImages();

  // EnvelopeOpened date label e.g. "26 MAI" / "26 MAY"
  const openedDateLabel = useMemo(() => {
    if (!state?.packOpenedAt) return '';
    try {
      const d = new Date(state.packOpenedAt);
      const day = String(d.getDate()).padStart(2, '0');
      const month = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-DE', { month: 'short' })
        .format(d)
        .replace('.', '')
        .toUpperCase();
      return `${day} ${month}`;
    } catch {
      return '';
    }
  }, [state?.packOpenedAt, locale]);

  // Fast cardId → upgradeLevel lookup so every card-rendering surface can
  // pull the right visual layers without re-iterating the deck.
  const upgradeLevels: Map<string, number> = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of state?.deck ?? []) map.set(d.cardId, d.upgradeLevel);
    return map;
  }, [state]);

  // Collection ("Sammlung") teaser cards (4): S2a → new ones first, then random. S2 → first 4.
  const sammlungCardIds: string[] = useMemo(() => {
    if (!state) return [];
    const owned = state.deck.map((d) => d.cardId);
    if (state.packOpenedToday && state.packOpenedCardIds.length > 0) {
      const others = owned.filter((id) => !state.packOpenedCardIds.includes(id));
      return [...state.packOpenedCardIds, ...others].slice(0, 4);
    }
    return owned.slice(0, 4);
  }, [state]);

  // Fanned triptych for the Tonight tile: 3 random cards from deck (deterministic enough).
  const tonightFanCardIds: string[] = useMemo(() => {
    if (!state) return [];
    return state.deck.slice(0, 3).map((d) => d.cardId);
  }, [state]);

  // Hero-slot card for builder tile: first card with archetype 'hero', else first card.
  const builderHeroCard: Card | null = useMemo(() => {
    if (!state) return null;
    for (const owned of state.deck) {
      const card = getCardById(owned.cardId);
      if (card?.archetype === 'hero') return card;
    }
    const first = state.deck[0];
    return first ? getCardById(first.cardId) ?? null : null;
  }, [state]);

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

  if (state.isFirstVisit) {
    return <MiraWelcomeSheet onGranted={refetch} />;
  }

  const showWaiting = state.packWaitingToday;
  const showOpened = !showWaiting && state.packOpenedToday;

  const heroTitleLead = showOpened
    ? t('miraCards.hub.opened.titleLead')
    : t('miraCards.hub.waiting.titleLead');
  const heroTitleAccent = showOpened
    ? t('miraCards.hub.opened.titleAccent')
    : t('miraCards.hub.waiting.titleAccent');
  const heroSubtitle = showOpened
    ? t('miraCards.hub.opened.subtitle', { count: state.packOpenedCardCount })
    : t('miraCards.hub.waiting.subtitle');
  // Hero CTA only renders for the waiting branch (S2). In the opened state (S2a)
  // the user reaches the deck via the collection's "ansehen ›" ("view") link instead.
  const heroCta = t('miraCards.hub.waiting.cta');
  const onHeroCta = () => router.push(`/mira-cards/pack${bookIdQuery}`);

  const dottedDivider = (
    <div
      aria-hidden="true"
      className="my-2"
      style={{ height: 1, borderTop: '1px dotted rgba(146,130,141,.55)' }}
    />
  );

  return (
    <div className="mx-auto max-w-[480px] px-5 py-6">
      {/* HERO */}
      <div className="text-center">
        <h1
          className="font-serif font-medium text-text-primary"
          style={{ fontSize: 30, lineHeight: 1.02, letterSpacing: '-0.02em' }}
        >
          {heroTitleLead}{' '}
          <span className="italic text-violet-ink">{heroTitleAccent}</span>
        </h1>
        <p
          className="font-serif italic text-text-secondary mt-1.5"
          style={{ fontSize: 13 }}
        >
          {heroSubtitle}
        </p>

        <div className="mt-4 flex justify-center" data-tour="mira-package-icon">
          {showOpened ? (
            <EnvelopeOpened
              w={208}
              h={110}
              wobble={-2}
              openedDateLabel={openedDateLabel}
              openedLabel={locale === 'en' ? 'OPENED' : 'GEÖFFNET'}
            />
          ) : (
            <Envelope w={200} h={126} wobble={-3} dust={6} animate />
          )}
        </div>

        {showWaiting && (
          <div className="mt-3 flex items-center justify-center gap-3">
            <InkLink size="lg" onClick={onHeroCta}>
              {heroCta}
            </InkLink>
            <span
              aria-hidden="true"
              className="font-serif italic text-violet-ink"
              style={{ fontSize: 20 }}
            >
              ›
            </span>
          </div>
        )}
      </div>

      {/* SAMMLUNG (collection) */}
      <div className="mt-6">
        <div className="flex items-baseline justify-between">
          <AtelierEyebrow>{t('miraCards.hub.sections.collection')}</AtelierEyebrow>
          <span className="font-serif italic text-text-muted" style={{ fontSize: 12 }}>
            <span className={showOpened ? 'text-violet-ink' : undefined}>{state.deckCount}</span>
            /{TOTAL_CARDS}
            {showOpened && state.packOpenedCardCount > 0 && (
              <span className="ml-1.5" style={{ color: 'var(--color-mint-dark)' }}>
                +{state.packOpenedCardCount}
              </span>
            )}
          </span>
        </div>
        {dottedDivider}
        <div className="flex gap-2 items-end">
          {sammlungCardIds.map((cardId, i) => {
            const card = getCardById(cardId);
            if (!card) return null;
            const isNew = showOpened && state.packOpenedCardIds.includes(cardId);
            return (
              <div key={cardId} className="relative">
                <MiraCardTile
                  card={card}
                  imageUrl={imageUrls.get(cardId)}
                  upgradeLevel={upgradeLevels.get(cardId) ?? 0}
                  animationProfile="reduced"
                  size="xs"
                  tilt={SAMMLUNG_TILTS[i]}
                  showName={false}
                  locale={locale}
                  onClick={() => router.push(`/mira-cards/deck/${cardId}${bookIdQuery}`)}
                />
                {isNew && (
                  <span
                    className="absolute font-sans font-bold uppercase"
                    style={{
                      top: -4,
                      left: -4,
                      fontSize: 6.5,
                      letterSpacing: '0.2em',
                      color: '#fdfbf7',
                      background: 'var(--color-mint-dark)',
                      padding: '1.5px 4px',
                      borderRadius: 1,
                      transform: 'rotate(-8deg)',
                      boxShadow: '0 2px 3px -1px rgba(0,0,0,.3)',
                    }}
                  >
                    {t('miraCards.hub.opened.newSticker')}
                  </span>
                )}
              </div>
            );
          })}
          <div className="flex-1 pl-1" data-tour="mira-collection-view">
            <InkLink size="sm" onClick={() => router.push(`/mira-cards/deck${bookIdQuery}`)}>
              {t('miraCards.hub.sections.collectionView')}
            </InkLink>
          </div>
        </div>
      </div>

      {/* ZAUBERSTAUB (magic dust) — link removed; the collection section above already
          owns the path into the deck where upgrades are reachable. */}
      <div className="mt-5">
        <AtelierEyebrow>{t('miraCards.hub.sections.dust')}</AtelierEyebrow>
        {dottedDivider}
        <div className="flex items-baseline gap-2.5" data-tour="mira-dust-counter">
          <span
            className="font-serif italic font-semibold text-violet-ink inline-flex items-baseline gap-1"
            style={{ fontSize: 24, lineHeight: 1 }}
          >
            <span style={{ color: '#caa14a' }}>✦</span>
            {state.miraDust}
          </span>
          <span className="font-serif italic text-text-muted" style={{ fontSize: 12 }}>
            {state.dustDuplicateCount > 0
              ? t('miraCards.hub.sections.dustFromDuplicates', { count: state.dustDuplicateCount })
              : t('miraCards.hub.sections.dustFromDuplicatesEmpty')}
          </span>
        </div>
      </div>

      {/* GESCHICHTE MACHEN (make a story) */}
      <div className="mt-5">
        <AtelierEyebrow>{t('miraCards.hub.sections.makeStory')}</AtelierEyebrow>
        {dottedDivider}
        <div className="grid grid-cols-2 gap-2.5" data-tour="mira-story-modes">
          {/* Tonight tile — whole sheet is clickable. Outer <button> owns the
              single click target; the inner "öffnen" ("open") line below is a visual
              span instead of an InkLink to avoid nested-button hydration. */}
          <button
            type="button"
            onClick={() => router.push(`/mira-cards/tonight${bookIdQuery}`)}
            className="w-full text-left"
          >
          <MaterialSheet tilt={-0.6} withFold={false} className="px-3 py-2.5">
            <AtelierEyebrow className="!text-[8.5px]">{t('miraCards.hub.tonightTile.eyebrow')}</AtelierEyebrow>
            <div
              className="font-serif font-medium text-text-primary mt-0.5"
              style={{ fontSize: 14, lineHeight: 1.1 }}
            >
              {t('miraCards.hub.tonightTile.title')}{' '}
              <span className="italic text-violet-ink">{t('miraCards.hub.tonightTile.titleAccent')}</span>
            </div>
            <div className="font-serif italic text-text-muted mt-px" style={{ fontSize: 10.5 }}>
              {showOpened && state.tonightNewlyPlayableToday > 0 ? (
                <span style={{ color: 'var(--color-mint-dark)', fontStyle: 'normal', fontWeight: 600 }}>
                  {t('miraCards.hub.tonightTile.blurbNewlyPlayable', { count: state.tonightNewlyPlayableToday })}
                </span>
              ) : (
                t('miraCards.hub.tonightTile.blurbWaiting')
              )}
            </div>
            {/* fanned triptych — uses MiraCardTile so upgrade overlays
                propagate automatically to the hub teaser. */}
            <div className="relative mx-auto mt-2" style={{ height: 56, width: 92 }}>
              {tonightFanCardIds.map((cardId, k) => {
                const card = getCardById(cardId);
                if (!card) return null;
                return (
                  <div
                    key={cardId}
                    style={{
                      position: 'absolute',
                      left: 14 + k * 22,
                      top: k * 2,
                      zIndex: k === 1 ? 2 : 1,
                      width: 34,
                      height: 48,
                    }}
                  >
                    <MiraCardTile
                      card={card}
                      imageUrl={imageUrls.get(cardId)}
                      upgradeLevel={upgradeLevels.get(cardId) ?? 0}
                      animationProfile="reduced"
                      size="xs"
                      tilt={[-9, 0, 9][k]}
                      showName={false}
                      locale={locale}
                      className="!w-full !h-full"
                    />
                  </div>
                );
              })}
            </div>
            <div
              className="mt-2 pt-1.5 flex items-baseline justify-between"
              style={{ borderTop: '1px dotted rgba(146,130,141,.45)' }}
            >
              <span className="inline-block font-serif italic font-medium border-b-[1.5px] text-violet-ink border-violet-ink text-sm pb-[1px]">
                {t('miraCards.hub.tonightTile.open')}
              </span>
              <span className="font-serif italic text-text-muted" style={{ fontSize: 10.5 }}>
                {t('miraCards.hub.tonightTile.playable', { count: state.tonightPlayableCount })}
              </span>
            </div>
          </MaterialSheet>
          </button>

          {/* Builder tile — same whole-card-clickable pattern */}
          <button
            type="button"
            onClick={() => router.push(`/mira-cards/builder${bookIdQuery}`)}
            className="w-full text-left"
          >
          <MaterialSheet tilt={0.5} withFold={false} className="px-3 py-2.5">
            <AtelierEyebrow className="!text-[8.5px]">{t('miraCards.hub.builderTile.eyebrow')}</AtelierEyebrow>
            <div
              className="font-serif font-medium text-text-primary mt-0.5"
              style={{ fontSize: 14, lineHeight: 1.1 }}
            >
              {t('miraCards.hub.builderTile.title')}{' '}
              <span className="italic text-violet-ink">{t('miraCards.hub.builderTile.titleAccent')}</span>
            </div>
            <div className="font-serif italic text-text-muted mt-px" style={{ fontSize: 10.5 }}>
              {t('miraCards.hub.builderTile.blurb')}
            </div>
            <div className="flex gap-1.5 mt-2 justify-center" style={{ height: 56 }}>
              {[
                { kind: 'filled' as const, card: builderHeroCard, tilt: -3 },
                { kind: 'die' as const, label: t('miraCards.hub.builderTile.slotSetting'), tilt: 1 },
                { kind: 'die' as const, label: t('miraCards.hub.builderTile.slotConflict'), tilt: -1 },
              ].map((s, k) => {
                if (s.kind === 'filled' && s.card) {
                  return (
                    <div key={k} style={{ width: 34, height: 48 }}>
                      <MiraCardTile
                        card={s.card}
                        imageUrl={imageUrls.get(s.card.id)}
                        upgradeLevel={upgradeLevels.get(s.card.id) ?? 0}
                        animationProfile="reduced"
                        size="xs"
                        tilt={s.tilt}
                        showName={false}
                        locale={locale}
                        className="!w-full !h-full"
                      />
                    </div>
                  );
                }
                return (
                  <div
                    key={k}
                    style={{
                      width: 34,
                      height: 48,
                      transform: `rotate(${s.tilt}deg)`,
                      background: 'rgba(253,251,247,.35)',
                      border: '1px dashed var(--color-violet-ink)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <div className="flex flex-col items-center gap-0.5 text-violet-ink">
                      <DiceGlyph />
                      <span
                        className="font-sans font-bold"
                        style={{ fontSize: 5.5, letterSpacing: '0.22em' }}
                      >
                        {s.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div
              className="mt-2 pt-1.5 flex items-baseline justify-between"
              style={{ borderTop: '1px dotted rgba(146,130,141,.45)' }}
            >
              <span className="inline-block font-serif italic font-medium border-b-[1.5px] text-violet-ink border-violet-ink text-sm pb-[1px]">
                {t('miraCards.hub.builderTile.build')}
              </span>
              <span
                className="inline-flex items-center gap-1 font-serif italic text-violet-ink"
                style={{ fontSize: 10.5 }}
              >
                <DiceGlyph />
                {t('miraCards.hub.builderTile.rollAll')}
              </span>
            </div>
          </MaterialSheet>
          </button>
        </div>
      </div>

      {/* Right-aligned footer link (the header back button covers "zurück", "back") */}
      <div className="mt-8 flex justify-end">
        <InkLink size="lg" onClick={() => router.push(`/mira-cards/deck${bookIdQuery}`)}>
          {t('miraCards.hub.sections.footerView')}
        </InkLink>
      </div>
    </div>
  );
}

// Tiny dice glyph used in the builder tile.
function DiceGlyph({ size = 10 }: { size?: number }) {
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
      <circle cx="11" cy="11" r="0.9" fill="currentColor" />
      <circle cx="8" cy="8.5" r="0.9" fill="currentColor" />
    </svg>
  );
}

export default function MiraCardsHubPage() {
  return (
    <ScreenLayout withFooter={false} scrollable>
      <Suspense
        fallback={
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        }
      >
        <MiraHubContent />
      </Suspense>
    </ScreenLayout>
  );
}
