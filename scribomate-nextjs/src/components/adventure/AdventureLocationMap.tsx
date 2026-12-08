'use client';

/**
 * AdventureLocationMap — hand-drawn parchment map of the adventure world.
 *
 * Wrapper around `<AdventureMapCanvas>`: provides the header + header buttons +
 * click handler for anchors (`takeMoveAction` → `router.back()`). The
 * actual rendering (Voronoi, roads, anchors, player pin) lives in the
 * shared canvas — same visual output as in the travel overlay.
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Loader2, AlertCircle, MapPin } from 'lucide-react';
import { useAdventureSession } from '@/lib/hooks/adventure/useAdventureSession';
import { useAdventureSfx } from '@/lib/hooks/adventure/useAdventureSfx';
import { useAudioPreferences } from '@/lib/hooks/adventure/useAudioPreferences';
import { useAdventureMapLayout } from '@/lib/hooks/adventure/useAdventureMapLayout';
import { AdventureMapCanvas } from '@/components/adventure/AdventureMapCanvas';
import { TravelOverlay } from '@/components/adventure/TravelOverlay';
import type {
  AdventureLocation,
  AdventureSkeleton,
} from '@/shared/types/adventure.types';

interface Props {
  adventureId: string;
}

export function AdventureLocationMap({ adventureId }: Props) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as
    | 'de'
    | 'en';

  const {
    isLoading,
    error,
    adventure,
    session,
    isProcessing,
    takeMoveAction,
    markTravelAnimatedTo,
  } = useAdventureSession(adventureId);

  // Back-arrow: use real browser-back when there's a stack entry to pop
  // (the common in-app flow Shell → Map). Falls back to direct nav for
  // the deep-link case (cold-loaded /adventure/[id]/map URL). This keeps
  // the history stack small — clicking the Shell's back arrow then
  // actually leaves the adventure, instead of re-entering the map.
  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(`/adventure/${adventureId}`);
    }
  };

  const skeleton = adventure?.skeleton ?? null;
  const state = session?.state ?? null;
  const layout = useAdventureMapLayout(adventureId, skeleton);
  const { prefs: audioPrefs } = useAudioPreferences();
  const sfx = useAdventureSfx(audioPrefs);

  const [travelState, setTravelState] = useState<{
    open: boolean;
    fromId: string;
    toId: string;
  } | null>(null);

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-amber-50">
        <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
      </div>
    );
  }

  if (error || !adventure || !session || !skeleton || !state) {
    return (
      <FullPageError
        title={t(
          'adventure.errors.session_load_failed',
          'Karte konnte nicht geladen werden.',
        )}
        detail={error}
        adventureId={adventureId}
      />
    );
  }

  if (!layout) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-amber-50 gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
        <p className="text-sm text-text-secondary">
          {t('adventure.map.computing_layout', 'Karte wird gezeichnet …')}
        </p>
      </div>
    );
  }

  const visited = new Set(state.visitedLocations ?? []);
  const currentLocation = skeleton.locations.find(
    (l) => l.id === state.currentLocationId,
  );
  const directConnections = new Set(currentLocation?.connectionIds ?? []);

  const handleLocationClick = async (loc: AdventureLocation) => {
    if (loc.id === state.currentLocationId) return;
    const isLocked = !!loc.requiredBeatId && loc.requiredBeatId > state.currentBeatId;
    if (isLocked) return;
    const canReach = directConnections.has(loc.id) || visited.has(loc.id);
    if (!canReach) return;
    if (isProcessing || travelState?.open) return;

    const fromId = state.currentLocationId;
    if (prefersReducedMotion) {
      await takeMoveAction(loc.id);
      // No animation here — but the shell's effect would still try to play
      // one on back-nav. Mark the transition consumed so it skips.
      markTravelAnimatedTo(loc.id);
      handleBack();
      return;
    }
    // Open overlay immediately; dispatch move in parallel. The shell's own
    // currentLocationId-effect won't fire until we navigate back, so this
    // map page owns the travel animation while it's mounted.
    setTravelState({ open: true, fromId, toId: loc.id });
    void takeMoveAction(loc.id);
  };

  const adventureTitle =
    adventure.title?.[locale] ?? adventure.title?.de ?? 'Adventure';

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        background:
          'radial-gradient(ellipse at center, #fbf4dc 0%, #f0e5c1 70%, #e8d9a4 100%)',
      }}
    >
      <header className="flex items-center justify-between border-b border-amber-900/30 px-4 py-3 bg-amber-50/80 backdrop-blur-sm sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="rounded p-1.5 hover:bg-amber-900/10 transition-colors"
            aria-label={t('common.back', 'Zurück')}
          >
            <ArrowLeft className="h-5 w-5 text-amber-900" />
          </button>
          <h1 className="font-semibold text-amber-900 truncate max-w-[60vw] font-serif">
            {adventureTitle}
          </h1>
        </div>
        <div className="flex items-center gap-1 text-xs text-amber-900/70">
          <MapPin className="h-4 w-4" />
          <span className="font-serif italic">
            {t('adventure.map.subtitle', 'Karte')}
          </span>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center overflow-hidden p-2">
        <AdventureMapCanvas
          nodes={layout.nodes}
          cells={layout.cells}
          seed={layout.seed}
          skeleton={skeleton}
          state={state}
          locale={locale}
          onLocationClick={handleLocationClick}
          isProcessing={isProcessing || !!travelState?.open}
          className="max-w-[min(100%,calc((100dvh-80px)*9/13))]"
        />
      </div>

      {travelState && (
        <TravelOverlay
          open={travelState.open}
          fromLocationId={travelState.fromId}
          toLocationId={travelState.toId}
          adventureId={adventureId}
          skeleton={skeleton}
          state={state}
          locale={locale}
          sfx={sfx}
          onComplete={() => {
            // Tell the Shell's overlay-effect to skip the duplicate
            // animation it would otherwise play on remount.
            markTravelAnimatedTo(travelState.toId);
            setTravelState(null);
            handleBack();
          }}
        />
      )}
    </div>
  );
}

function FullPageError({
  title,
  detail,
  adventureId,
}: {
  title: string;
  detail: string | null;
  adventureId: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-amber-50 p-8 text-center">
      <AlertCircle className="h-10 w-10 text-red-500 mb-3" />
      <h1 className="text-lg font-semibold text-text-primary mb-2">{title}</h1>
      {detail && <p className="text-sm text-text-secondary mb-4">{detail}</p>}
      <Link
        href={`/adventure/${adventureId}`}
        className="inline-flex items-center gap-2 rounded-md bg-violet-500 text-white px-3 py-1.5 text-sm font-medium hover:bg-violet-600 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        {t('common.back', 'Zurück')}
      </Link>
    </div>
  );
}

// Type reference so the AdventureSkeleton import is not pruned.
export type _AdventureMapSkeletonRef = AdventureSkeleton;
