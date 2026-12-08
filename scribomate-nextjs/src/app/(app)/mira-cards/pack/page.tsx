'use client';

/**
 * Mira Cards Pack page — daily pack opening flow.
 *
 * Stages:
 *   closed         → User sees Envelope visual + intro text (S3 mock)
 *   opening        → Server RPC call
 *   revealed       → Reveal layout. Two branches inside:
 *                    · S5 — single card AND it is a duplicate → dust-trail layout
 *                    · S4 — otherwise (1 new, 2 new, or 2-card mixed) → reveal layout
 *                      with whisper-boxes; duplicate cards in a mixed pull get
 *                      an inline dust badge (mini ✦ + amount).
 *   already-opened → Today's pack already drawn; redirect-style notice
 */

import React, { Suspense, useState, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation, Trans } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { MaterialSheet, AtelierEyebrow, InkLink, Envelope } from '@/design-system/atelier';
import { MiraCardReveal } from '@/components/MiraCards/MiraCardReveal';
import { PackOpeningOverlay } from '@/components/MiraCards/PackOpeningOverlay';
import { getCardById, getAllCards, type CardRarity } from '@/lib/miraCards/loadCards';
import { useMiraState } from '@/lib/hooks/mira/useMiraState';
import { useMiraCardImages } from '@/lib/hooks/mira/useMiraCardImages';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';

const TOTAL_CARDS = getAllCards().length;

// Tone → left-edge color for the whisper-box border (S4). Keeps each card's
// archetype palette readable in the reveal accent strip.
const TONE_EDGE: Record<string, string> = {
  red: '#7f1d1d',
  amber: '#92400e',
  cyan: '#155e75',
  orange: '#9a3412',
  violet: '#4c1d95',
  green: '#14532d',
  mint: '#065f46',
};

function toneEdge(tone: string): string {
  return TONE_EDGE[tone] ?? '#4c1d95';
}
interface DrawnCard {
  card_id: string;
  is_duplicate: boolean;
  dust_delta: number;
  rarity: CardRarity;
}

interface OpenResult {
  success: boolean;
  error_code?: string;
  message?: string;
  pack_id?: string;
  was_wonder_day?: boolean;
  card_count?: number;
  cards?: DrawnCard[];
}

function PackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const incomingBookId = searchParams?.get('bookId') ?? null;
  const bookIdQuery = incomingBookId ? `?bookId=${incomingBookId}` : '';
  const { t, i18n } = useTranslation();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as 'de' | 'en';
  const { state, refetch } = useMiraState();
  const { imageUrls } = useMiraCardImages();
  const [stage, setStage] = useState<'closed' | 'opening' | 'animating' | 'revealed' | 'already-opened'>('closed');
  const [result, setResult] = useState<OpenResult | null>(null);

  // Date formatted like "26. MAI 2026" (de) / "26 MAY 2026" (en) for the closed-stage eyebrow.
  const todayEyebrow = useMemo(() => {
    const d = new Date();
    const day = String(d.getDate()).padStart(2, '0');
    const month = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-DE', { month: 'short' })
      .format(d)
      .replace('.', '')
      .toUpperCase();
    const year = d.getFullYear();
    return locale === 'en' ? `${day} ${month} ${year}` : `${day}. ${month} ${year}`;
  }, [locale]);

  const handleOpen = async () => {
    setStage('opening');
    try {
      const res = await apiFetch('/api/mira-cards/pack/open', { method: 'POST' });
      const data = (await res.json()) as OpenResult;
      setResult(data);
      if (!data.success && data.error_code === 'already_opened_today') {
        setStage('already-opened');
      } else if (data.success) {
        // Play the pack-opening animation overlay first. On its completion
        // (after the user clicks "Einsammeln", "collect") we advance to the revealed
        // page with whisper boxes etc.
        setStage('animating');
        // Refresh hub state in background while the animation runs.
        void refetch();
      } else {
        // Unknown error — fall back to closed state with error
        setStage('closed');
      }
    } catch (err) {
      logger.error('[mira-cards/pack] open failed', { context: 'MiraPack', error: String(err) });
      setStage('closed');
    }
  };

  return (
    <div className="mx-auto max-w-[480px] px-5 py-6 text-center">
      {stage === 'closed' && (
        <>
          <AtelierEyebrow tone="muted" className="mb-2">{todayEyebrow}</AtelierEyebrow>
          <h1
            className="font-serif font-medium text-text-primary mb-10"
            style={{ fontSize: 28, lineHeight: 1.04, letterSpacing: '-0.02em' }}
          >
            {t('miraCards.pack.closed.titleLead')}{' '}
            <span className="italic text-violet-ink">
              {t('miraCards.pack.closed.titleAccent')}
            </span>
          </h1>

          <button
            type="button"
            onClick={handleOpen}
            className="block mx-auto cursor-pointer"
            aria-label={t('miraCards.pack.closed.ariaOpen')}
          >
            <Envelope w={300} h={188} dust={9} animate />
          </button>

          <p
            className="font-serif italic text-text-secondary mt-10 px-6"
            style={{ fontSize: 14, lineHeight: 1.45 }}
          >
            {t('miraCards.pack.closed.whisper')}
          </p>

          <div className="mt-8 flex flex-col items-center gap-1">
            <InkLink size="lg" onClick={handleOpen}>
              {t('miraCards.pack.closed.cta')}
            </InkLink>
            <span className="font-serif italic text-text-muted" style={{ fontSize: 12 }}>
              {t('miraCards.pack.closed.tapHint')}
            </span>
          </div>

          <div className="mt-6 flex justify-center">
            <span
              className="inline-flex items-center gap-1.5 font-sans font-bold uppercase text-violet-ink"
              style={{
                padding: '5px 10px 5px 9px',
                borderRadius: 1,
                border: '0.8px dashed rgba(76,29,149,.4)',
                background: 'rgba(237,233,254,.4)',
                fontSize: 9,
                letterSpacing: '0.22em',
              }}
            >
              {t('miraCards.pack.closed.freeDaily')}
            </span>
          </div>

          <div className="mt-10 flex justify-end">
            <InkLink
              size="md"
              onClick={() => router.push('/dashboard')}
              className="opacity-60"
            >
              {t('miraCards.pack.closed.later')}
            </InkLink>
          </div>
        </>
      )}

      {stage === 'opening' && (
        <div className="py-20">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-violet-ink" />
        </div>
      )}

      {stage === 'animating' && result?.success && result.cards && (
        <PackOpeningOverlay
          cards={result.cards}
          imageUrls={imageUrls}
          onComplete={() => setStage('revealed')}
        />
      )}

      {stage === 'revealed' && result?.success && result.cards && (
        <RevealStage
          cards={result.cards}
          wasWonderDay={result.was_wonder_day ?? false}
          locale={locale}
          imageUrls={imageUrls}
          deckCount={state?.deckCount ?? 0}
          miraDust={state?.miraDust ?? 0}
          onContinue={() => router.push(`/mira-cards${bookIdQuery}`)}
          t={t}
        />
      )}

      {stage === 'already-opened' && (
        <MaterialSheet className="px-6 py-6">
          <h1 className="font-serif text-xl text-text-primary mb-2">{t('miraCards.pack.alreadyOpened')}</h1>
          <p className="font-serif italic text-text-secondary mb-5 text-sm">
            {t('miraCards.pack.comeBackTomorrow')}
          </p>
          <div className="flex justify-center">
            <InkLink onClick={() => router.push(`/mira-cards${bookIdQuery}`)}>{t('miraCards.celebration.backToHub')}</InkLink>
          </div>
        </MaterialSheet>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Reveal-stage components
// ─────────────────────────────────────────────────────────────────────────────

type TFn = ReturnType<typeof useTranslation>['t'];

interface RevealStageProps {
  cards: DrawnCard[];
  wasWonderDay: boolean;
  locale: 'de' | 'en';
  imageUrls: Map<string, string>;
  deckCount: number;
  miraDust: number;
  onContinue: () => void;
  t: TFn;
}

function RevealStage({
  cards,
  wasWonderDay,
  locale,
  imageUrls,
  deckCount,
  miraDust,
  onContinue,
  t,
}: RevealStageProps) {
  // S5 — single card, and it is a duplicate
  if (cards.length === 1 && cards[0]!.is_duplicate) {
    return (
      <DuplicateSoloLayout
        card={cards[0]!}
        locale={locale}
        imageUrls={imageUrls}
        miraDust={miraDust}
        onContinue={onContinue}
        t={t}
      />
    );
  }
  // S4 — 1 new, 2 new, or 2-card mixed (with inline dust badges on dup ones)
  return (
    <RevealLayout
      cards={cards}
      wasWonderDay={wasWonderDay}
      locale={locale}
      imageUrls={imageUrls}
      deckCount={deckCount}
      onContinue={onContinue}
      t={t}
    />
  );
}

// ── S5 — single duplicate to dust ───────────────────────────────────────────
interface DuplicateSoloLayoutProps {
  card: DrawnCard;
  locale: 'de' | 'en';
  imageUrls: Map<string, string>;
  miraDust: number;
  onContinue: () => void;
  t: TFn;
}

function DuplicateSoloLayout({
  card: drawn,
  locale,
  imageUrls,
  miraDust,
  onContinue,
  t,
}: DuplicateSoloLayoutProps) {
  const card = getCardById(drawn.card_id);
  if (!card) return null;
  return (
    <>
      <AtelierEyebrow tone="muted" className="mb-1.5">
        {t('miraCards.pack.duplicate.eyebrow')}
      </AtelierEyebrow>
      <h1
        className="font-serif font-medium text-text-primary"
        style={{ fontSize: 26, lineHeight: 1.05, letterSpacing: '-0.02em' }}
      >
        {t('miraCards.pack.duplicate.titleLead')}{' '}
        <span className="italic text-violet-ink">
          {t('miraCards.pack.duplicate.titleAccent')}
        </span>
      </h1>
      <div
        aria-hidden="true"
        className="mx-9 mt-3.5 mb-1"
        style={{ height: 1, borderTop: '1px dotted rgba(146,130,141,.55)' }}
      />

      {/* Card + dust trail */}
      <div className="mt-8 flex justify-center">
        <div className="relative">
          <MiraCardReveal
            card={card}
            imageUrl={imageUrls.get(drawn.card_id)}
            locale={locale}
            tilt={-3}
          />
          <DustTrailLarge amount={drawn.dust_delta} label={t('miraCards.pack.duplicate.plaqueLabel')} />
        </div>
      </div>

      {/* Whisper */}
      <p
        className="font-serif italic text-text-secondary mt-16 px-8"
        style={{ fontSize: 14, lineHeight: 1.45 }}
      >
        „{card.i18n[locale].whisper}"
      </p>

      {/* "Bestand jetzt" (current holdings) */}
      <div className="mt-10 flex items-center justify-center gap-2">
        <span
          className="font-sans font-bold uppercase text-text-muted"
          style={{ fontSize: 9, letterSpacing: '0.22em' }}
        >
          {t('miraCards.pack.duplicate.currentDustLabel')}
        </span>
        <span
          className="font-serif italic font-semibold inline-flex items-baseline gap-1"
          style={{ fontSize: 17, color: 'var(--color-violet-ink)' }}
        >
          <span style={{ color: '#caa14a' }}>✦</span>
          {miraDust}
        </span>
      </div>

      {/* Right-aligned CTA */}
      <div className="mt-8 flex justify-end">
        <InkLink size="lg" onClick={onContinue}>
          {t('miraCards.pack.duplicate.cta')}
        </InkLink>
      </div>
    </>
  );
}

// ── S4 — reveal (1 new, 2 new, or 2 mixed) ──────────────────────────────────
interface RevealLayoutProps {
  cards: DrawnCard[];
  wasWonderDay: boolean;
  locale: 'de' | 'en';
  imageUrls: Map<string, string>;
  deckCount: number;
  onContinue: () => void;
  t: TFn;
}

function RevealLayout({
  cards,
  wasWonderDay,
  locale,
  imageUrls,
  deckCount,
  onContinue,
  t,
}: RevealLayoutProps) {
  const isPair = cards.length === 2;
  return (
    <>
      {wasWonderDay && (
        <AtelierEyebrow tone="muted" className="mb-1.5">
          {t('miraCards.pack.reveal.wonderDayEyebrow')}
        </AtelierEyebrow>
      )}
      <h1
        className="font-serif font-medium text-text-primary"
        style={{ fontSize: 26, lineHeight: 1.05, letterSpacing: '-0.02em' }}
      >
        <Trans
          i18nKey={isPair ? 'miraCards.pack.reveal.title2' : 'miraCards.pack.reveal.title1'}
          components={{ accent: <span className="italic text-violet-ink" /> }}
        />
      </h1>
      <div
        aria-hidden="true"
        className="mx-9 mt-3.5 mb-1"
        style={{ height: 1, borderTop: '1px dotted rgba(146,130,141,.55)' }}
      />

      {/* Cards */}
      <div className="flex justify-center items-start gap-3 mt-6 px-4">
        {cards.map((drawn, i) => {
          const card = getCardById(drawn.card_id);
          if (!card) return null;
          const tilt = isPair ? (i === 0 ? -5 : 5) : 0;
          const topOffset = isPair ? (i === 0 ? 14 : 0) : 0;
          return (
            <div key={drawn.card_id} className="relative" style={{ marginTop: topOffset }}>
              <MiraCardReveal
                card={card}
                imageUrl={imageUrls.get(drawn.card_id)}
                locale={locale}
                tilt={tilt}
              />
              {drawn.is_duplicate && <DustBadgeInline amount={drawn.dust_delta} />}
            </div>
          );
        })}
      </div>

      {/* Whisper boxes */}
      <div className="mt-5 flex gap-2.5 px-5">
        {cards.map((drawn) => {
          const card = getCardById(drawn.card_id);
          if (!card) return null;
          const edge = toneEdge(card.tone);
          const rarityLabel = t(`miraCards.rarity.${drawn.rarity}`);
          return (
            <div
              key={drawn.card_id}
              className="flex-1 text-left"
              style={{
                borderLeft: `2px solid ${edge}`,
                background: 'rgba(253,251,247,.5)',
                padding: '8px 10px 8px 11px',
              }}
            >
              <div
                className="font-sans font-bold uppercase"
                style={{ fontSize: 8, letterSpacing: '0.22em', color: edge }}
              >
                {drawn.is_duplicate
                  ? t('miraCards.pack.reveal.cardLabelDuplicate', { rarity: rarityLabel })
                  : t('miraCards.pack.reveal.cardLabelNew', { rarity: rarityLabel })}
              </div>
              <div
                className="font-serif italic text-text-secondary mt-1"
                style={{ fontSize: 11, lineHeight: 1.35 }}
              >
                „{card.i18n[locale].whisper}"
              </div>
            </div>
          );
        })}
      </div>

      {/* Collection-now ornament */}
      <div className="mt-12 flex items-center justify-center gap-2.5">
        <span style={{ width: 28, height: 1, background: 'rgba(76,29,149,.35)' }} aria-hidden="true" />
        <span className="font-serif italic text-violet-ink" style={{ fontSize: 13 }}>
          {t('miraCards.pack.reveal.collectionNow', { owned: deckCount, total: TOTAL_CARDS })}
        </span>
        <span style={{ width: 28, height: 1, background: 'rgba(76,29,149,.35)' }} aria-hidden="true" />
      </div>

      {/* Right-aligned CTA */}
      <div className="mt-6 flex justify-end">
        <InkLink size="lg" onClick={onContinue}>
          {t('miraCards.pack.reveal.cta')}
        </InkLink>
      </div>
    </>
  );
}

// ── Dust visuals ────────────────────────────────────────────────────────────

interface DustTrailLargeProps {
  amount: number;
  label: string;
}

function DustTrailLarge({ amount, label }: DustTrailLargeProps) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        top: -8,
        right: -90,
        width: 110,
        height: 220,
        pointerEvents: 'none',
      }}
    >
      {/* Drifting sparkles */}
      {Array.from({ length: 14 }).map((_, i) => {
        const x = (i * 13 + 9) % 100;
        const y = (i * 17) % 200;
        const s = 3 + (i % 3);
        return (
          <span
            key={i}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: s,
              height: s,
              borderRadius: '50%',
              background: i % 3 === 0 ? '#caa14a' : 'var(--color-violet-ink)',
              opacity: 0.55 + (i % 3) * 0.15,
              boxShadow: '0 0 6px rgba(202,161,74,.45)',
            }}
          />
        );
      })}
      {/* Big star */}
      <div
        style={{
          position: 'absolute',
          top: 30,
          left: 18,
          fontFamily: 'Lora, serif',
          fontSize: 64,
          color: '#caa14a',
          filter: 'drop-shadow(0 0 12px rgba(202,161,74,.55))',
          transform: 'rotate(-12deg)',
          lineHeight: 1,
        }}
      >
        ✦
      </div>
      {/* +N plaque */}
      <div
        style={{
          position: 'absolute',
          top: 100,
          left: 6,
          padding: '5px 9px',
          background: '#fdfbf7',
          border: '1.4px solid var(--color-violet-ink)',
          borderRadius: 2,
          transform: 'rotate(-6deg)',
          boxShadow: '0 6px 12px -4px rgba(60,40,20,.35)',
        }}
      >
        <div
          className="font-sans font-bold uppercase"
          style={{
            fontSize: 7.5,
            letterSpacing: '0.24em',
            color: 'var(--color-violet-ink)',
          }}
        >
          {label}
        </div>
        <div
          className="font-serif italic font-semibold"
          style={{
            fontSize: 22,
            color: 'var(--color-violet-ink)',
            lineHeight: 1,
          }}
        >
          +{amount}
        </div>
      </div>
    </div>
  );
}

interface DustBadgeInlineProps {
  amount: number;
}

function DustBadgeInline({ amount }: DustBadgeInlineProps) {
  // Small overlay used on duplicate cards in a mixed-pull S4 layout.
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        right: -10,
        bottom: -6,
        padding: '3px 7px',
        background: '#fdfbf7',
        border: '1.2px solid var(--color-violet-ink)',
        borderRadius: 2,
        transform: 'rotate(-6deg)',
        boxShadow: '0 4px 8px -2px rgba(60,40,20,.35)',
        display: 'flex',
        alignItems: 'center',
        gap: 4,
      }}
    >
      <span style={{ color: '#caa14a', fontSize: 14, lineHeight: 1 }}>✦</span>
      <span
        className="font-serif italic font-semibold text-violet-ink"
        style={{ fontSize: 13, lineHeight: 1 }}
      >
        +{amount}
      </span>
    </div>
  );
}

export default function MiraPackPage() {
  return (
    <ScreenLayout withFooter={false} scrollable>
      <OfflineGate>
        <Suspense fallback={<div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin" /></div>}>
          <PackContent />
        </Suspense>
      </OfflineGate>
    </ScreenLayout>
  );
}
