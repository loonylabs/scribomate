'use client';

/**
 * Mira Cards Upgrade Showcase page (S10 mock).
 *
 * URL: /mira-cards/deck/[cardId]/upgrade
 *
 * Layout:
 *   - Atelier eyebrow "SCHAU-KASTEN" + serif title + subtitle + dust balance
 *   - 2×2 grid: OHNE / GOLDRAHMEN / GLITZER-HOLO / LEBENDIGE KARTE
 *     Each cell renders the SAME card with the corresponding upgrade
 *     applied via MiraCardReveal (animationProfile=full) so the user
 *     sees what they're buying. Cells have per-step "freischalten" CTA.
 *   - Rarity legend below explaining that rarity is fixed at draw-time.
 *   - Bottom: just a left-aligned "‹ Karte" back link (action is per-cell).
 */

import React, { Suspense, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { AtelierEyebrow, InkLink } from '@/design-system/atelier';
import { MiraCardReveal } from '@/components/MiraCards/MiraCardReveal';
import { useMiraState } from '@/lib/hooks/mira/useMiraState';
import { useMiraCardImages } from '@/lib/hooks/mira/useMiraCardImages';
import { getCardById } from '@/lib/miraCards/loadCards';
import {
  UPGRADE_COST,
  UPGRADE_GOLD,
  UPGRADE_HOLO,
  UPGRADE_LIVING,
  hasUpgrade,
  type UpgradeFlag,
} from '@/lib/miraCards/algorithm';
import { apiFetch } from '@/lib/api/apiFetch';

interface ShowcaseCell {
  /** 0 = "OHNE" base preview, otherwise a single bitmask flag (1|2|4). */
  flag: 0 | UpgradeFlag;
  labelKey: string;
  hintKey: string;
  cost: number | null;
  tilt: number;
}

const CELLS: ShowcaseCell[] = [
  { flag: 0, labelKey: 'miraCards.upgradePage.cellLabelNone', hintKey: 'miraCards.upgradePage.cellHintNone', cost: null, tilt: -1.5 },
  { flag: UPGRADE_GOLD, labelKey: 'miraCards.upgradePage.cellLabelGold', hintKey: 'miraCards.upgradePage.cellHintGold', cost: UPGRADE_COST[UPGRADE_GOLD], tilt: 1 },
  { flag: UPGRADE_HOLO, labelKey: 'miraCards.upgradePage.cellLabelHolo', hintKey: 'miraCards.upgradePage.cellHintHolo', cost: UPGRADE_COST[UPGRADE_HOLO], tilt: -1 },
  { flag: UPGRADE_LIVING, labelKey: 'miraCards.upgradePage.cellLabelLiving', hintKey: 'miraCards.upgradePage.cellHintLiving', cost: UPGRADE_COST[UPGRADE_LIVING], tilt: 1.5 },
];

function UpgradeShowcaseContent() {
  const params = useParams<{ cardId: string }>();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as 'de' | 'en';
  const { state, isLoading, refetch } = useMiraState();
  const { imageUrls } = useMiraCardImages();
  const [pending, setPending] = useState<UpgradeFlag | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
  if (!card || !owned || !state) {
    return (
      <div className="mx-auto max-w-[480px] px-5 py-12 text-center">
        <p className="font-serif italic text-text-secondary">
          {t('miraCards.deck.lockedCard')}
        </p>
      </div>
    );
  }

  const currentLevel = owned.upgradeLevel;

  const handleUpgrade = async (upgradeFlag: UpgradeFlag) => {
    setPending(upgradeFlag);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/mira-cards/upgrade-card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardId: card.id, upgradeFlag }),
      });
      const data = await res.json();
      if (!data.success) {
        if (data.error_code === 'insufficient_dust') {
          setErrorMsg(t('miraCards.cardDetail.upgrades.insufficient'));
        } else {
          setErrorMsg(data.message ?? t('miraCards.errors.pipelineFailed'));
        }
      } else {
        await refetch();
      }
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="mx-auto max-w-[480px] px-5 py-6">
      {/* HEADER */}
      <div>
        <AtelierEyebrow>{t('miraCards.upgradePage.eyebrow')}</AtelierEyebrow>
        <h1
          className="font-serif font-medium text-text-primary mt-1"
          style={{ fontSize: 22, lineHeight: 1.04, letterSpacing: '-0.02em' }}
        >
          {t('miraCards.upgradePage.titleLead')}{' '}
          <span className="italic text-violet-ink">{t('miraCards.upgradePage.titleAccent')}</span>
        </h1>
        <div className="flex items-baseline justify-between mt-1.5">
          <span
            className="font-serif italic text-text-muted flex-1"
            style={{ fontSize: 12 }}
          >
            {t('miraCards.upgradePage.subtitle')}
          </span>
          <span
            className="font-serif italic font-semibold text-violet-ink inline-flex items-baseline gap-1 flex-shrink-0"
            style={{ fontSize: 13 }}
          >
            <span style={{ color: '#caa14a' }}>✦</span>
            {state.miraDust}
          </span>
        </div>
      </div>

      {/* 2×2 GRID — each cell is independent now: user can buy any single
          flag regardless of the others' state. */}
      <div className="mt-5 grid grid-cols-2 gap-3">
        {CELLS.map((cell) => {
          const isBaseCell = cell.flag === 0;
          const isApplied = !isBaseCell && hasUpgrade(currentLevel, cell.flag as UpgradeFlag);
          const cost = cell.cost;
          const canAfford = cost === null ? true : state.miraDust >= cost;
          const isPending = pending === cell.flag;
          const isPurchasable = !isBaseCell && !isApplied && canAfford && pending === null;

          return (
            <div
              key={cell.flag}
              className="relative flex flex-col items-center px-2.5 py-3 rounded-[2px]"
              style={{
                background: isBaseCell ? 'rgba(245,242,235,.45)' : 'rgba(253,251,247,.55)',
                border: '1px solid var(--color-border)',
                boxShadow: '0 4px 8px -4px rgba(60,40,20,.20)',
              }}
            >
              <AtelierEyebrow className="!text-[8.5px]">{t(cell.labelKey)}</AtelierEyebrow>

              {/* The card preview with ONLY this upgrade applied — isolated
                  so the Holo cell doesn't carry the gold frame, and Living
                  doesn't carry gold+holo. Stacking happens in the real-world
                  use (Card-Detail Hero, Deck-Grid, etc.). */}
              <div className="mt-1.5">
                <MiraCardReveal
                  card={card}
                  imageUrl={cardId ? imageUrls.get(cardId) : undefined}
                  locale={locale}
                  width={108}
                  tilt={cell.tilt}
                  upgradeLevel={cell.flag}
                  animationProfile="full"
                  isolatedUpgrade
                  showName={false}
                />
              </div>

              {/* Cost row */}
              <div
                className="mt-2.5 pt-1.5 w-full flex items-baseline justify-between"
                style={{ borderTop: '1px dotted rgba(146,130,141,.45)' }}
              >
                {cost === null ? (
                  <span
                    className="font-serif italic text-text-muted"
                    style={{ fontSize: 11 }}
                  >
                    {t('miraCards.upgradePage.cellBaseState')}
                  </span>
                ) : (
                  <span
                    className="font-serif italic font-semibold text-violet-ink inline-flex items-baseline gap-1"
                    style={{ fontSize: 13 }}
                  >
                    <span style={{ color: '#caa14a' }}>✦</span>
                    {cost}
                  </span>
                )}

                {isBaseCell ? null : isApplied ? (
                  <span
                    className="font-sans font-bold uppercase text-mint-dark"
                    style={{ fontSize: 9, letterSpacing: '0.22em' }}
                  >
                    ✓ {t('miraCards.upgradePage.cellApplied')}
                  </span>
                ) : isPurchasable ? (
                  <button
                    type="button"
                    onClick={() => handleUpgrade(cell.flag as UpgradeFlag)}
                    disabled={isPending}
                    className="font-sans font-bold uppercase text-violet-ink border-b-[1.5px] border-violet-ink pb-[1px] disabled:opacity-40 transition-opacity hover:opacity-80"
                    style={{ fontSize: 9, letterSpacing: '0.22em' }}
                  >
                    {isPending ? '…' : t('miraCards.upgradePage.cellAction')}
                  </button>
                ) : !canAfford ? (
                  <span
                    className="font-sans font-bold uppercase text-burgundy/70"
                    style={{ fontSize: 9, letterSpacing: '0.22em' }}
                  >
                    {t('miraCards.cardDetail.upgrades.insufficient')}
                  </span>
                ) : null}
              </div>

              {/* Hint sentence */}
              <p
                className="font-serif italic text-text-muted text-center mt-1.5"
                style={{
                  fontSize: 10,
                  lineHeight: 1.3,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {t(cell.hintKey)}
              </p>
            </div>
          );
        })}
      </div>

      {errorMsg && (
        <p className="text-sm text-burgundy text-center mt-3">{errorMsg}</p>
      )}

      {/* Footer back-link — action is per-cell, no global confirm here */}
      <div className="mt-7 flex justify-start">
        <InkLink size="md" onClick={() => router.push(`/mira-cards/deck/${cardId}`)}>
          {t('miraCards.upgradePage.backToCard')}
        </InkLink>
      </div>
    </div>
  );
}

export default function MiraUpgradeShowcasePage() {
  return (
    <ScreenLayout withFooter={false} scrollable>
      <OfflineGate>
        <Suspense
          fallback={
            <div className="flex justify-center py-20">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          }
        >
          <UpgradeShowcaseContent />
        </Suspense>
      </OfflineGate>
    </ScreenLayout>
  );
}
