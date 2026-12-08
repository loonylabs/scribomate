'use client';

/**
 * Mira Cards Builder page (S9 mock — Hearthstone-style picker).
 *
 * 3 mandatory slots (Hero / Setting / Conflict) + 2 optional slots
 * (Object, Virtue). Each slot opens a full-screen picker modal with
 * blurred backdrop, the slot centred top, and a horizontally scrollable
 * row of the user's owned cards at the bottom. Tap OR drag-drop a row
 * card into the slot → drop animation (shake + particle burst) → close.
 *
 * "Komplett würfeln" ("roll everything") in the header rolls all 3 mandatory
 * slots at once. The "Geschichte erzählen ›" ("tell the story") footer opens a
 * confirm modal with an optional freetext prompt before triggering the LLM
 * pipeline.
 */

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { AtelierEyebrow, InkLink } from '@/design-system/atelier';
import { useMiraState } from '@/lib/hooks/mira/useMiraState';
import { useMiraCardImages } from '@/lib/hooks/mira/useMiraCardImages';
import { useMiraInitiate } from '@/lib/hooks/mira/useMiraInitiate';
import { useMiraPipelineResume } from '@/lib/hooks/mira/useMiraPipelineResume';
import { MiraKidInfoChip, MiraKidInfoSheet } from '@/components/MiraCards/MiraKidInfoChip';
import { MiraBuilderSlot, MiraBuilderOptionalSlot, DiceGlyph } from '@/components/MiraCards/MiraBuilderSlot';
import { MiraBuilderCardPicker } from '@/components/MiraCards/MiraBuilderCardPicker';
import { MiraBuilderConfirmModal } from '@/components/MiraCards/MiraBuilderConfirmModal';
import { MiraPipelineProgress } from '@/components/MiraCards/MiraPipelineProgress';
import { getCardById, getCardsByArchetype, type CardArchetype } from '@/lib/miraCards/loadCards';

import { apiFetch } from '@/lib/api/apiFetch';

type SlotArchetype = 'hero' | 'setting' | 'conflict' | 'object' | 'virtue';

function BuilderContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const incomingBookId = searchParams?.get('bookId') ?? null;
  const { t, i18n } = useTranslation();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as 'de' | 'en';
  const { state, refetch } = useMiraState();
  const { imageUrls } = useMiraCardImages();
  const { initiate, isSubmitting, error: initError } = useMiraInitiate();

  const [heroId, setHeroId] = useState<string | null>(null);
  const [settingId, setSettingId] = useState<string | null>(null);
  const [conflictId, setConflictId] = useState<string | null>(null);
  const [objectId, setObjectId] = useState<string | null>(null);
  const [virtueId, setVirtueId] = useState<string | null>(null);

  const [pickerArchetype, setPickerArchetype] = useState<SlotArchetype | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [freeform, setFreeform] = useState('');
  const [kidSheetOpen, setKidSheetOpen] = useState(false);
  const [shakingSlot, setShakingSlot] = useState<SlotArchetype | null>(null);

  const [pipelineJobId, setPipelineJobId] = useState<string | null>(null);
  const [pipelineBookId, setPipelineBookId] = useState<string | null>(incomingBookId);

  const { resumedPipelineId } = useMiraPipelineResume(incomingBookId);
  useEffect(() => {
    if (resumedPipelineId && !pipelineJobId) setPipelineJobId(resumedPipelineId);
  }, [resumedPipelineId, pipelineJobId]);

  const ownedIds = useMemo(
    () => new Set(state?.deck.map((d) => d.cardId) ?? []),
    [state?.deck],
  );
  const upgradeLevels = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of state?.deck ?? []) map.set(d.cardId, d.upgradeLevel);
    return map;
  }, [state?.deck]);

  // Setter helpers — kicks the shake animation on the corresponding slot.
  const setSlot = (archetype: SlotArchetype, cardId: string | null) => {
    switch (archetype) {
      case 'hero':
        setHeroId(cardId);
        break;
      case 'setting':
        setSettingId(cardId);
        break;
      case 'conflict':
        setConflictId(cardId);
        break;
      case 'object':
        setObjectId(cardId);
        break;
      case 'virtue':
        setVirtueId(cardId);
        break;
    }
    if (cardId !== null) {
      setShakingSlot(archetype);
      window.setTimeout(() => setShakingSlot(null), 240);
    }
  };

  const getSlotId = (archetype: SlotArchetype): string | null => {
    switch (archetype) {
      case 'hero':
        return heroId;
      case 'setting':
        return settingId;
      case 'conflict':
        return conflictId;
      case 'object':
        return objectId;
      case 'virtue':
        return virtueId;
    }
  };

  const rollSlot = (archetype: SlotArchetype) => {
    const pool = getCardsByArchetype(archetype as CardArchetype).filter((c) => ownedIds.has(c.id));
    if (pool.length === 0) {
      // No owned cards — open picker (which will show the empty-state sheet)
      setPickerArchetype(archetype);
      return;
    }
    const currentId = getSlotId(archetype);
    const remaining = pool.filter((c) => c.id !== currentId);
    const candidates = remaining.length > 0 ? remaining : pool;
    const pick = candidates[Math.floor(Math.random() * candidates.length)]!;
    setSlot(archetype, pick.id);
  };

  const handleRollAll = () => {
    rollSlot('hero');
    rollSlot('setting');
    rollSlot('conflict');
  };

  const handleSaveKidInfo = async (name: string, age: number) => {
    await apiFetch('/api/mira-cards/kid-info', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, age }),
    });
    await refetch();
  };

  const openConfirm = () => {
    if (!state?.kidName || !state.kidAge) {
      setKidSheetOpen(true);
      return;
    }
    if (!heroId || !settingId || !conflictId) return;
    setFreeform('');
    setConfirmOpen(true);
  };

  const handleTell = async () => {
    if (!heroId || !settingId || !conflictId || !state?.kidName || !state.kidAge) return;
    const result = await initiate({
      mode: 'builder',
      body: {
        bookId: incomingBookId ?? undefined,
        mode: 'builder',
        builder: {
          heroId,
          settingId,
          conflictId,
          optionalObjectId: objectId ?? undefined,
          optionalVirtueId: virtueId ?? undefined,
          freeformPrompt: freeform.trim() || undefined,
        },
        childName: state.kidName,
        childAge: state.kidAge,
        bookLanguage: locale,
      },
    });
    if (result.ok) {
      setPipelineJobId(result.jobId);
      if (result.bookId) {
        setPipelineBookId(result.bookId);
        if (!incomingBookId) {
          router.replace(`/mira-cards/builder?bookId=${result.bookId}`);
        }
      }
      setConfirmOpen(false);
    }
  };

  if (pipelineJobId && pipelineBookId) {
    return <MiraPipelineProgress pipelineId={pipelineJobId} bookId={pipelineBookId} />;
  }

  if (!state) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  const heroCard = heroId ? getCardById(heroId) : null;
  const settingCard = settingId ? getCardById(settingId) : null;
  const conflictCard = conflictId ? getCardById(conflictId) : null;
  const objectCard = objectId ? getCardById(objectId) : null;
  const virtueCard = virtueId ? getCardById(virtueId) : null;

  const canTell = Boolean(heroCard && settingCard && conflictCard);

  return (
    <div className="mx-auto max-w-[480px] px-5 py-6">
      {/* HEADER */}
      <div>
        <AtelierEyebrow>{t('miraCards.builder.atelierEyebrow')}</AtelierEyebrow>
        <h1
          className="font-serif font-medium text-text-primary mt-1"
          style={{ fontSize: 22, lineHeight: 1.04, letterSpacing: '-0.02em' }}
        >
          {t('miraCards.builder.titleLead')}{' '}
          <span className="italic text-violet-ink">{t('miraCards.builder.titleAccent')}</span>
        </h1>
        <div className="flex items-center gap-2.5 mt-1.5">
          <span
            className="font-serif italic text-text-muted flex-1"
            style={{ fontSize: 12 }}
          >
            {t('miraCards.builder.subtitleAtelier')}
          </span>
          <button
            type="button"
            onClick={handleRollAll}
            data-tour="mira-roll-all"
            className="inline-flex items-center gap-1.5 font-sans font-bold uppercase text-violet-ink hover:opacity-70 transition-opacity flex-shrink-0"
            style={{ fontSize: 9, letterSpacing: '0.22em' }}
            aria-label={t('miraCards.builder.rollAllAction')}
          >
            <DiceGlyph size={12} />
            {t('miraCards.builder.rollAllAction')}
          </button>
        </div>
      </div>

      {/* Kid info chip — subtle, below the header */}
      <div className="mt-3 flex justify-start">
        <MiraKidInfoChip
          name={state.kidName}
          age={state.kidAge}
          onEdit={() => setKidSheetOpen(true)}
        />
      </div>

      {/* 3 mandatory slots */}
      <div className="mt-4 flex flex-col gap-2.5" data-tour="mira-builder-slots">
        <MiraBuilderSlot
          archetype="hero"
          card={heroCard}
          imageUrl={heroId ? imageUrls.get(heroId) : undefined}
          upgradeLevel={heroId ? upgradeLevels.get(heroId) ?? 0 : 0}
          locale={locale}
          shaking={shakingSlot === 'hero'}
          onPick={() => setPickerArchetype('hero')}
          onRoll={() => rollSlot('hero')}
        />
        <MiraBuilderSlot
          archetype="setting"
          card={settingCard}
          imageUrl={settingId ? imageUrls.get(settingId) : undefined}
          upgradeLevel={settingId ? upgradeLevels.get(settingId) ?? 0 : 0}
          locale={locale}
          shaking={shakingSlot === 'setting'}
          onPick={() => setPickerArchetype('setting')}
          onRoll={() => rollSlot('setting')}
        />
        <MiraBuilderSlot
          archetype="conflict"
          card={conflictCard}
          imageUrl={conflictId ? imageUrls.get(conflictId) : undefined}
          upgradeLevel={conflictId ? upgradeLevels.get(conflictId) ?? 0 : 0}
          locale={locale}
          shaking={shakingSlot === 'conflict'}
          onPick={() => setPickerArchetype('conflict')}
          onRoll={() => rollSlot('conflict')}
        />
      </div>

      {/* Optional extras — dashed mini-boxes */}
      <div
        className="mt-4 pt-2.5"
        style={{ borderTop: '1px dotted rgba(146,130,141,.55)' }}
        data-tour="mira-optional-slots"
      >
        <div className="flex items-baseline justify-between mb-2">
          <AtelierEyebrow tone="text2">
            {t('miraCards.builder.optionalEyebrow')}
          </AtelierEyebrow>
          <span
            className="font-serif italic text-text-muted"
            style={{ fontSize: 10.5 }}
          >
            {t('miraCards.builder.optionalHint')}
          </span>
        </div>
        <div className="flex gap-2">
          <MiraBuilderOptionalSlot
            archetype="object"
            card={objectCard}
            locale={locale}
            onPick={() => setPickerArchetype('object')}
            onRoll={() => rollSlot('object')}
          />
          <MiraBuilderOptionalSlot
            archetype="virtue"
            card={virtueCard}
            locale={locale}
            onPick={() => setPickerArchetype('virtue')}
            onRoll={() => rollSlot('virtue')}
          />
        </div>
      </div>

      {initError && (
        <p className="text-sm text-burgundy text-center mt-4">
          {initError.kind === 'insufficient-credits'
            ? t('miraCards.errors.pipelineFailed')
            : 'message' in initError
              ? (initError as { message: string }).message
              : t('miraCards.errors.pipelineFailed')}
        </p>
      )}

      {/* Footer CTA */}
      <div className="mt-8 flex justify-end items-baseline gap-2">
        {!canTell && (
          <span
            className="font-serif italic text-text-muted"
            style={{ fontSize: 12 }}
          >
            {t('miraCards.builder.incomplete')}
          </span>
        )}
        <InkLink
          size="lg"
          onClick={openConfirm}
          className={!canTell ? 'opacity-40 pointer-events-none' : undefined}
        >
          {t('miraCards.builder.footerCta')}
        </InkLink>
      </div>

      {/* Modals */}
      {pickerArchetype && (
        <MiraBuilderCardPicker
          archetype={pickerArchetype as CardArchetype}
          selectedCardId={getSlotId(pickerArchetype)}
          ownedCardIds={ownedIds}
          imageUrls={imageUrls}
          upgradeLevels={upgradeLevels}
          locale={locale}
          onSelect={(cardId) => setSlot(pickerArchetype, cardId)}
          onClear={() => {
            setSlot(pickerArchetype, null);
            setPickerArchetype(null);
          }}
          onClose={() => setPickerArchetype(null)}
        />
      )}

      {confirmOpen && heroCard && settingCard && conflictCard && (
        <MiraBuilderConfirmModal
          cards={{
            hero: heroCard,
            setting: settingCard,
            conflict: conflictCard,
            object: objectCard,
            virtue: virtueCard,
          }}
          imageUrls={imageUrls}
          locale={locale}
          freeform={freeform}
          setFreeform={setFreeform}
          onConfirm={handleTell}
          onCancel={() => setConfirmOpen(false)}
          isSubmitting={isSubmitting}
        />
      )}

      <MiraKidInfoSheet
        open={kidSheetOpen}
        initialName={state.kidName}
        initialAge={state.kidAge}
        onClose={() => setKidSheetOpen(false)}
        onSave={handleSaveKidInfo}
      />
    </div>
  );
}

export default function MiraBuilderPage() {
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
          <BuilderContent />
        </Suspense>
      </OfflineGate>
    </ScreenLayout>
  );
}
