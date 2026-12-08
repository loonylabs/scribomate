'use client';

/**
 * Mira Cards — single card detail + upgrade page (S7a mock).
 *
 * URL: /mira-cards/deck/[cardId] (semantic slug like 'hero-dragon')
 *
 * Layout:
 *   - Custom top-bar: back arrow ◂ + "KARTOTHEK" (card index) eyebrow + DustCount
 *   - Hero: MiraCardReveal (art-only) with CrystalGem top-left + Stamp top-right
 *   - Below card: archetype eyebrow + name + crystal-bullet rarity line + whisper
 *   - Persona sheet (strength/weakness/bio) if present
 *   - Crystal legend (all 4 tiers with brilliant-cut gem + label)
 *   - "Aufwerten" (upgrade): 3-col MaterialSheet grid with label + short desc + dust cost
 */

import React, { Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import {
  MaterialSheet,
  AtelierEyebrow,
  InkLink,
  Stamp,
  CrystalGem,
  CRYSTAL_PALETTE,
  type CrystalRarity,
} from '@/design-system/atelier';
import { useMiraState } from '@/lib/hooks/mira/useMiraState';
import { useMiraCardImages } from '@/lib/hooks/mira/useMiraCardImages';
import { MiraCardReveal } from '@/components/MiraCards/MiraCardReveal';
import { getCardById } from '@/lib/miraCards/loadCards';
import { UPGRADE_GOLD, UPGRADE_HOLO, UPGRADE_LIVING, hasUpgrade } from '@/lib/miraCards/algorithm';

function stampParts(dateString: string, locale: 'de' | 'en') {
  const d = new Date(dateString);
  const day = String(d.getDate()).padStart(2, '0');
  const month = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-DE', { month: 'short' })
    .format(d)
    .replace('.', '')
    .toUpperCase();
  const year = String(d.getFullYear());
  return { day, month, year };
}

function DetailContent() {
  const params = useParams<{ cardId: string }>();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as 'de' | 'en';
  const { state, isLoading, error, refetch } = useMiraState();
  const { imageUrls } = useMiraCardImages();

  const cardId = params?.cardId;
  const card = cardId ? getCardById(cardId) : null;
  const owned = state?.deck.find((d) => d.cardId === cardId);

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin" />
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
  if (!card) {
    return (
      <div className="mx-auto max-w-[480px] px-5 py-8 text-center">
        <p className="text-text-secondary">Karte nicht gefunden.</p>
      </div>
    );
  }
  if (!owned) {
    return (
      <div className="mx-auto max-w-[480px] px-5 py-8 text-center">
        <p className="text-text-secondary italic">{t('miraCards.deck.lockedCard')}</p>
        <p className="text-text-muted text-sm mt-2">Diese Karte besitzt du noch nicht.</p>
      </div>
    );
  }

  const i18nCard = card.i18n[locale];
  const currentLevel = owned.upgradeLevel;
  const stamp = stampParts(owned.acquiredAt, locale);
  const rarityPalette = CRYSTAL_PALETTE[card.rarity as CrystalRarity];
  const archetypeLabel = t(`miraCards.archetypeLabel.${card.archetype}`);

  // Build a feature-list string from the bitmask. None → "Noch nicht aufgewertet" ("not upgraded yet").
  const upgradeFeatures: string[] = [];
  if (hasUpgrade(currentLevel, UPGRADE_GOLD)) upgradeFeatures.push(t('miraCards.cardDetail.upgrades.gold'));
  if (hasUpgrade(currentLevel, UPGRADE_HOLO)) upgradeFeatures.push(t('miraCards.cardDetail.upgrades.holo'));
  if (hasUpgrade(currentLevel, UPGRADE_LIVING)) upgradeFeatures.push(t('miraCards.cardDetail.upgrades.animated'));
  const statusText = upgradeFeatures.length === 0
    ? t('miraCards.cardDetail.upgradeStatus.none')
    : t('miraCards.cardDetail.upgradeStatus.active', { features: upgradeFeatures.join(' · ') });

  return (
    <div className="mx-auto max-w-[480px] pb-10 pt-6">
      {/* HERO CARD — art-only + crystal top-left + stamp top-right */}
      <div className="flex justify-center px-5">
        <MiraCardReveal
          card={card}
          imageUrl={cardId ? imageUrls.get(cardId) : undefined}
          locale={locale}
          width={200}
          showName={false}
          tilt={-1.4}
          upgradeLevel={currentLevel}
          animationProfile="full"
          topLeftOverlay={<CrystalGem rarity={card.rarity as CrystalRarity} size={42} />}
          topRightOverlay={<Stamp day={stamp.day} month={stamp.month} year={stamp.year} size={0.72} rotate={6} />}
        />
      </div>

      {/* BELOW CARD — eyebrow + name + crystal-bullet rarity line + whisper */}
      <div className="text-center px-7 mt-5">
        <AtelierEyebrow>{archetypeLabel}</AtelierEyebrow>
        <h1
          className="font-serif font-medium text-text-primary mt-1"
          style={{ fontSize: 22, lineHeight: 1.05, letterSpacing: '-0.02em' }}
        >
          {i18nCard.name}
        </h1>

        {/* Rarity line with Crystal-Gem bullets */}
        <div className="mt-2 inline-flex items-center gap-2">
          <span style={{ width: 16, height: 1, background: rarityPalette.dark }} aria-hidden="true" />
          <CrystalGem rarity={card.rarity as CrystalRarity} size={18} />
          <span
            className="font-sans font-bold uppercase"
            style={{ fontSize: 8.5, letterSpacing: '0.28em', color: rarityPalette.dark }}
          >
            {t(`miraCards.rarity.${card.rarity}`)}
          </span>
          <CrystalGem rarity={card.rarity as CrystalRarity} size={18} />
          <span style={{ width: 16, height: 1, background: rarityPalette.dark }} aria-hidden="true" />
        </div>

        <p
          className="font-serif italic text-text-secondary mt-2.5"
          style={{ fontSize: 14, lineHeight: 1.45 }}
        >
          „{i18nCard.whisper}"
        </p>
      </div>

      {/* PERSONA (optional) */}
      {i18nCard.persona && (
        <MaterialSheet className="mt-5 mx-5 px-4 py-4">
          <div className="space-y-3">
            <div>
              <AtelierEyebrow className="mb-1">{t('miraCards.cardDetail.persona.strength')}</AtelierEyebrow>
              <p className="font-serif text-sm text-text-primary leading-snug">{i18nCard.persona.strength}</p>
            </div>
            <div>
              <AtelierEyebrow className="mb-1">{t('miraCards.cardDetail.persona.weakness')}</AtelierEyebrow>
              <p className="font-serif text-sm text-text-primary leading-snug">{i18nCard.persona.weakness}</p>
            </div>
            <div>
              <AtelierEyebrow className="mb-1">{t('miraCards.cardDetail.persona.bio')}</AtelierEyebrow>
              <p className="font-serif text-sm text-text-secondary italic leading-snug">{i18nCard.persona.bio}</p>
            </div>
          </div>
        </MaterialSheet>
      )}

      {/* AUFWERTEN (upgrade) — compact status row + CTA into the "Schaukasten" (showcase) */}
      <MaterialSheet className="mt-6 mx-5 px-4 py-3.5">
        <div className="flex items-baseline justify-between">
          <AtelierEyebrow>{t('miraCards.cardDetail.upgrades.title')}</AtelierEyebrow>
          <span
            className="font-serif italic font-semibold text-violet-ink inline-flex items-baseline gap-1"
            style={{ fontSize: 12 }}
          >
            <span style={{ color: '#caa14a' }}>✦</span>
            {state.miraDust}
          </span>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between gap-3">
          <span
            className="font-serif italic text-text-secondary flex-1"
            style={{ fontSize: 13, lineHeight: 1.3 }}
          >
            {statusText}
          </span>
          <InkLink
            size="md"
            onClick={() => router.push(`/mira-cards/deck/${cardId}/upgrade`)}
          >
            {t('miraCards.cardDetail.upgrades.openShowcase')}
          </InkLink>
        </div>
      </MaterialSheet>
    </div>
  );
}

export default function MiraCardDetailPage() {
  return (
    <ScreenLayout withFooter={false} scrollable>
      <Suspense
        fallback={
          <div className="flex justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        }
      >
        <DetailContent />
      </Suspense>
    </ScreenLayout>
  );
}
