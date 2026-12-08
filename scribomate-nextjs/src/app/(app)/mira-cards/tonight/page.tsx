'use client';

/**
 * Mira Cards Tonight page (S8 mock).
 *
 * Flow:
 *   1. Load /api/mira-cards/tonight/pitches?age=X — 4 random with lock-status
 *   2. MiraPitchTile renders each as atelier sheet with triptych + lock-pills
 *   3. Tap "Erzählen ›" ("tell ›") on a playable pitch → opens PlayConfirmModal with
 *      optional freetext-prompt → confirm → useMiraInitiate → jobId
 *   4. MiraPipelineProgress takes over (auto-redirects to reader on done)
 */

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { AtelierEyebrow, InkLink } from '@/design-system/atelier';
import { useMiraState } from '@/lib/hooks/mira/useMiraState';
import { useMiraInitiate } from '@/lib/hooks/mira/useMiraInitiate';
import { useMiraPipelineResume } from '@/lib/hooks/mira/useMiraPipelineResume';
import { useMiraCardImages } from '@/lib/hooks/mira/useMiraCardImages';
import { MiraKidInfoChip, MiraKidInfoSheet } from '@/components/MiraCards/MiraKidInfoChip';
import { MiraPitchTile } from '@/components/MiraCards/MiraPitchTile';
import { MiraPipelineProgress } from '@/components/MiraCards/MiraPipelineProgress';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';

interface PitchData {
  id: string;
  ageRange: { min: number; max: number };
  durationMin: number;
  tone: string;
  mood: string;
  requires: { hero: string; setting: string; conflict: string };
  imageUrl: string | null;
  playable: boolean;
  missingCardIds: string[];
  i18n: Record<'de' | 'en', { title: string; blurb: string }>;
}

const PITCH_TILTS = [-0.4, 0.3, -0.5, 0.2];

function TonightContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const incomingBookId = searchParams?.get('bookId') ?? null;
  const bookIdQuery = incomingBookId ? `?bookId=${incomingBookId}` : '';
  const { t, i18n } = useTranslation();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as 'de' | 'en';
  const { state, refetch } = useMiraState();
  const { imageUrls } = useMiraCardImages();
  const { initiate, isSubmitting, error: initError } = useMiraInitiate();
  const [pitches, setPitches] = useState<PitchData[]>([]);
  const [loadingPitches, setLoadingPitches] = useState(true);
  const [kidSheetOpen, setKidSheetOpen] = useState(false);
  const [playModalPitch, setPlayModalPitch] = useState<PitchData | null>(null);
  const [freeform, setFreeform] = useState('');
  const [pipelineJobId, setPipelineJobId] = useState<string | null>(null);
  const [pipelineBookId, setPipelineBookId] = useState<string | null>(incomingBookId);

  // Resume in-flight pipeline if exists
  const { resumedPipelineId } = useMiraPipelineResume(incomingBookId);
  useEffect(() => {
    if (resumedPipelineId && !pipelineJobId) {
      setPipelineJobId(resumedPipelineId);
    }
  }, [resumedPipelineId, pipelineJobId]);

  const loadPitches = useCallback(async () => {
    setLoadingPitches(true);
    try {
      const ageQuery = state?.kidAge ? `?age=${state.kidAge}` : '';
      const res = await apiFetch(`/api/mira-cards/tonight/pitches${ageQuery}`);
      const data = await res.json();
      setPitches(data.pitches ?? []);
    } catch (err) {
      logger.error('[mira-cards/tonight] Failed to load pitches', {
        context: 'MiraTonight',
        error: String(err),
      });
    } finally {
      setLoadingPitches(false);
    }
  }, [state?.kidAge]);

  useEffect(() => {
    if (state) {
      void loadPitches();
    }
  }, [state, loadPitches]);

  const handleSaveKidInfo = async (name: string, age: number) => {
    await apiFetch('/api/mira-cards/kid-info', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, age }),
    });
    await refetch();
  };

  const openPlayModal = (pitch: PitchData) => {
    if (!state?.kidName || !state.kidAge) {
      setKidSheetOpen(true);
      return;
    }
    setFreeform('');
    setPlayModalPitch(pitch);
  };

  const confirmPlay = async () => {
    if (!playModalPitch || !state?.kidName || !state.kidAge) return;
    const result = await initiate({
      mode: 'tonight',
      body: {
        bookId: incomingBookId ?? undefined,
        mode: 'tonight',
        tonight: {
          pitchId: playModalPitch.id,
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
          router.replace(`/mira-cards/tonight?bookId=${result.bookId}`);
        }
      }
      setPlayModalPitch(null);
    }
  };

  // cardId → upgradeLevel for the pitch triptychons (so upgrades show up
  // on the pitch tiles even before the user opens the deck).
  const upgradeLevels: Map<string, number> = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of state?.deck ?? []) map.set(d.cardId, d.upgradeLevel);
    return map;
  }, [state?.deck]);

  // Dynamic subtitle: count of playable vs locked pitches
  const { playableCount, lockedCount } = useMemo(() => {
    let p = 0;
    let l = 0;
    for (const pitch of pitches) {
      if (pitch.playable) p += 1;
      else l += 1;
    }
    return { playableCount: p, lockedCount: l };
  }, [pitches]);

  const subtitle =
    pitches.length === 0
      ? ''
      : playableCount === pitches.length
        ? t('miraCards.tonight.subtitleAllPlayable')
        : playableCount === 0
          ? t('miraCards.tonight.subtitleAllLocked')
          : t('miraCards.tonight.subtitleMixed', {
              playable: playableCount,
              locked: lockedCount,
            });

  // If pipeline is running, show progress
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

  return (
    <div className="mx-auto max-w-[480px] px-5 py-6">
      {/* HEADER */}
      <div>
        <AtelierEyebrow>{t('miraCards.tonight.kuratiertEyebrow')}</AtelierEyebrow>
        <h1
          className="font-serif font-medium text-text-primary mt-1"
          style={{ fontSize: 22, lineHeight: 1.04, letterSpacing: '-0.02em' }}
        >
          {t('miraCards.tonight.titleLead')}{' '}
          <span className="italic text-violet-ink">
            {t('miraCards.tonight.titleAccent')}
          </span>
        </h1>
        {!loadingPitches && pitches.length > 0 && (
          <div className="flex items-center gap-2.5 mt-1.5">
            <span
              className="font-serif italic text-text-muted flex-1"
              style={{ fontSize: 12 }}
            >
              {subtitle}
            </span>
            <button
              type="button"
              onClick={loadPitches}
              data-tour="mira-shuffle-pitches"
              className="font-sans font-bold uppercase text-violet-ink hover:opacity-70 transition-opacity flex-shrink-0"
              style={{ fontSize: 9, letterSpacing: '0.22em' }}
              aria-label={t('miraCards.tonight.shuffleAction')}
            >
              🜔 {t('miraCards.tonight.shuffleAction')}
            </button>
          </div>
        )}
      </div>

      {/* KID-INFO-CHIP — subtle, below the header */}
      <div className="mt-3 flex justify-start">
        <MiraKidInfoChip
          name={state.kidName}
          age={state.kidAge}
          onEdit={() => setKidSheetOpen(true)}
        />
      </div>

      {/* PITCH LIST */}
      {loadingPitches ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : pitches.length === 0 ? (
        <p className="text-center text-text-secondary italic py-8">
          {t('miraCards.tonight.noPitches')}
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-2.5">
          {pitches.map((p, i) => (
            <MiraPitchTile
              key={p.id}
              pitch={p}
              locale={locale}
              imageUrls={imageUrls}
              upgradeLevels={upgradeLevels}
              tilt={PITCH_TILTS[i % PITCH_TILTS.length]}
              onPlay={() => openPlayModal(p)}
              isSubmitting={isSubmitting && playModalPitch?.id === p.id}
            />
          ))}
        </div>
      )}

      {initError && (
        <p className="text-sm text-burgundy text-center mt-4">
          {initError.kind === 'insufficient-credits'
            ? t('miraCards.errors.pipelineFailed')
            : 'message' in initError
              ? (initError as { message: string }).message
              : t('miraCards.errors.pipelineFailed')}
        </p>
      )}

      {/* FOOTER — right-aligned single CTA */}
      <div className="mt-6 flex justify-end">
        <InkLink size="lg" onClick={() => router.push(`/mira-cards/builder${bookIdQuery}`)}>
          {t('miraCards.tonight.footerCta')}
        </InkLink>
      </div>

      <MiraKidInfoSheet
        open={kidSheetOpen}
        initialName={state.kidName}
        initialAge={state.kidAge}
        onClose={() => setKidSheetOpen(false)}
        onSave={handleSaveKidInfo}
      />

      {playModalPitch && (
        <PlayConfirmModal
          pitch={playModalPitch}
          locale={locale}
          freeform={freeform}
          setFreeform={setFreeform}
          onConfirm={confirmPlay}
          onCancel={() => setPlayModalPitch(null)}
          isSubmitting={isSubmitting}
        />
      )}
    </div>
  );
}

// ── PlayConfirmModal — centered overlay with backdrop click to close ────────
interface PlayConfirmModalProps {
  pitch: PitchData;
  locale: 'de' | 'en';
  freeform: string;
  setFreeform: (v: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  isSubmitting: boolean;
}

function PlayConfirmModal({
  pitch,
  locale,
  freeform,
  setFreeform,
  onConfirm,
  onCancel,
  isSubmitting,
}: PlayConfirmModalProps) {
  const { t } = useTranslation();
  const i18n = pitch.i18n[locale];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-black/40"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-surface rounded-md w-full max-w-[420px] shadow-xl"
        style={{ padding: '20px 22px' }}
      >
        <AtelierEyebrow tone="muted" className="mb-1">
          {t('miraCards.tonight.playModal.title')}
        </AtelierEyebrow>
        <h2
          className="font-serif font-medium text-text-primary mb-4"
          style={{ fontSize: 18, lineHeight: 1.15 }}
        >
          {i18n.title}
        </h2>

        <label className="block">
          <span
            className="font-sans font-bold uppercase text-text-secondary"
            style={{ fontSize: 9, letterSpacing: '0.22em' }}
          >
            {t('miraCards.tonight.playModal.freetextLabel')}
          </span>
          <textarea
            value={freeform}
            onChange={(e) => setFreeform(e.target.value)}
            placeholder={t('miraCards.tonight.playModal.freetextPlaceholder')}
            maxLength={500}
            rows={3}
            className="mt-1.5 w-full px-3 py-2 border border-border rounded-md bg-background text-sm font-serif italic"
          />
        </label>

        <div className="mt-5 flex items-center justify-between">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="font-serif italic text-text-muted hover:opacity-70 transition-opacity disabled:opacity-40"
            style={{ fontSize: 14 }}
          >
            {t('miraCards.tonight.playModal.cancel')}
          </button>
          <InkLink size="lg" onClick={onConfirm}>
            {isSubmitting ? '…' : t('miraCards.tonight.playModal.playCta')}
          </InkLink>
        </div>
      </div>
    </div>
  );
}

export default function MiraTonightPage() {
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
          <TonightContent />
        </Suspense>
      </OfflineGate>
    </ScreenLayout>
  );
}
