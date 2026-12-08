'use client';

/**
 * ListenPlayerPage — fullscreen audio-player at /listen/[bookId].
 *
 * Orchestrates everything: book metadata, resolved tracks (sections +
 * GDrive blobs), resume-position, the gapless engine, MediaSession,
 * sleep-timer, speed-control. Renders the empty-state when the book has
 * zero voiced (TTS-rendered) chapters, or the GDrive-reconnect banner when blob
 * resolution fails on auth.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { useBookFromUrl } from '@/lib/hooks/useBookFromUrl';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useResolvedTracks } from '@/lib/hooks/listen/useResolvedTracks';
import { useListeningPosition } from '@/lib/hooks/listen/useListeningPosition';
import {
  useAudioPlayerEngine,
  type AudioTrack,
} from '@/lib/hooks/listen/useAudioPlayerEngine';
import { useMediaSession } from '@/lib/hooks/listen/useMediaSession';
import { useSleepTimer } from '@/lib/hooks/listen/useSleepTimer';
import { useToast } from '@/lib/hooks/useToast';
import { PlayerCover } from './PlayerCover';
import { PlayerControls } from './PlayerControls';
import { PlayerProgressBar } from './PlayerProgressBar';
import { PlayerMenu } from './PlayerMenu';
import { PlayerTracklist } from './PlayerTracklist';
import { PlayerEmptyState } from './PlayerEmptyState';
import { PlayerAuthBanner } from './PlayerAuthBanner';
import { DownloadButton } from '@/components/pwa/DownloadButton';
import type { DownloadSection } from '@/lib/storage/offlineDownload.service';
import { useOfflineAutoReplace } from '@/lib/hooks/pwa/useOfflineAutoReplace';
import { useMiraCardImages } from '@/lib/hooks/mira/useMiraCardImages';
import { resolveMiraHeroCardId } from '@/lib/miraCards/resolveMiraHeroCardId';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import type { IllustrationData } from '@/shared/types/tti.types';

/**
 * Outer page — resolves bookId from the URL and gates rendering.
 * Calling the heavy hook stack with an empty bookId would fire
 * /api/exports/section-audio/history/ → 404 (see the bug encountered
 * during initial integration). Once bookId is non-null we delegate to
 * <ListenPlayerInner> which can assume a string bookId for its entire
 * hook tree.
 */
export function ListenPlayerPage() {
  const { bookId, isReady } = useBookFromUrl({ required: true, redirectTo: '/' });

  // Wait until the book metadata (incl. title) is in the storage context.
  // Without this gate the cover briefly shows "Unbenannt" + the title row
  // an ellipsis "…" placeholder before the syncFromServer call lands.
  if (!bookId || !isReady) {
    return (
      <ScreenLayout withHeader={false} withFooter={false}>
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-text-muted" />
        </div>
      </ScreenLayout>
    );
  }

  return <ListenPlayerInner bookId={bookId} />;
}

function ListenPlayerInner({ bookId }: { bookId: string }) {
  const router = useRouter();
  const { t } = useTranslation();
  const toast = useToast();
  // `bookTitle` is the row-level `cnt_books.title` column — populated after
  // syncFromServer completes (gated by `isReady` in the outer page). We
  // don't read `data.book.title` because that's the JSONB-nested title
  // which is only set for some book types (book-creator); whiteboard +
  // story-spark books leave it undefined.
  const { bookTitle: rawBookTitle, data: bookStorageData } = useScribomateBookStorage();
  const bookTitle = rawBookTitle ?? '';
  const bookForCover = useMemo(
    () => ({ id: bookId, title: bookTitle || '—' }),
    [bookId, bookTitle],
  );

  // Cover resolver: for Lite-generated books, show the first available character
  // or section-moment image as the cover. Falls back to <BookCover> when
  // nothing is available. Since the storage refactor, `image.imageUrl` holds
  // the bare GDrive file ID; older data has a proxy URL there — used as
  // `MediaRef.fileId` that would hit a 404, so only values that are NOT
  // URL-shaped are accepted.
  const illustrationMediaRef = useMemo<MediaRef | null>(() => {
    const illustration = (bookStorageData as { illustration?: IllustrationData }).illustration;
    if (!illustration) return null;

    const asFileId = (value: string | undefined): string | null => {
      if (!value) return null;
      // GDrive file IDs are alphanumeric + `-_`, never `/`, `:` or `?`.
      // Anything containing URL characters is legacy proxy output and is
      // skipped on purpose → BookCover fallback instead of a 404 spinner.
      if (/[/:?]/.test(value)) return null;
      return value;
    };

    const fromCharacter = illustration.characters
      ?.map((c) => asFileId(c.defaultRender?.image?.imageUrl))
      .find((id) => id !== null);
    if (fromCharacter) {
      return { kind: 'gdrive', fileId: fromCharacter, cachePolicy: 'immutable-long' };
    }

    if (illustration.sections) {
      for (const sectionEntry of Object.values(illustration.sections)) {
        const moments = (sectionEntry as { moments?: Array<{ image?: { imageUrl?: string } }> }).moments;
        const fromMoment = moments?.map((m) => asFileId(m?.image?.imageUrl)).find((id) => id !== null);
        if (fromMoment) {
          return { kind: 'gdrive', fileId: fromMoment, cachePolicy: 'immutable-long' };
        }
        const singleImage = asFileId((sectionEntry as { image?: { imageUrl?: string } }).image?.imageUrl);
        if (singleImage) {
          return { kind: 'gdrive', fileId: singleImage, cachePolicy: 'immutable-long' };
        }
      }
    }

    return null;
  }, [bookStorageData]);

  // Zero-cost cover fallback for Mira books: when there's no generated
  // illustration (the common case — usually only story + audio are created,
  // no Lite run), show the chosen hero card image instead of the CSS
  // <BookCover> placeholder. The hero card-id is derived from the persisted
  // `book.miraSeed`; the signed Supabase URL comes from the existing
  // (PWA-cached) card-images endpoint. The companion hero gets the image, not
  // the child protagonist — by design (the child has no image unless Lite runs).
  const miraHeroCardId = useMemo(
    () =>
      resolveMiraHeroCardId(
        (bookStorageData as { book?: { miraSeed?: unknown } }).book?.miraSeed,
      ),
    [bookStorageData],
  );
  // Only fetch when we actually need the fallback: a Mira hero exists AND no
  // real illustration cover was resolved. Keeps non-Mira players from loading
  // all 37 card images.
  const { imageUrls: miraCardImages } = useMiraCardImages({
    enabled: !!miraHeroCardId && !illustrationMediaRef,
  });
  const miraFallbackUrl = miraHeroCardId
    ? (miraCardImages.get(miraHeroCardId) ?? null)
    : null;

  const {
    tracks,
    playableTracks,
    isLoading,
    anyNeedsAuth,
    exportAudio,
  } = useResolvedTracks(bookId);

  const { position, isLoaded: positionLoaded, persist: persistPosition } =
    useListeningPosition(bookId);

  // Engine input: only the playable subset. We map sectionId → engine track.
  const engineTracks = useMemo<AudioTrack[]>(
    () =>
      playableTracks.map((t) => ({
        id: t.id,
        name: t.name,
        blobUrl: t.blobUrl!,
        duration: t.duration,
      })),
    [playableTracks],
  );

  // Resolve initial position once both the tracks and the saved position
  // have settled. After that, the engine takes over.
  const { initialTrackIndex, initialPositionSeconds } = useMemo(() => {
    if (!positionLoaded || engineTracks.length === 0) {
      return { initialTrackIndex: 0, initialPositionSeconds: 0 };
    }
    if (!position) {
      return { initialTrackIndex: 0, initialPositionSeconds: 0 };
    }
    const idx = engineTracks.findIndex((t) => t.id === position.sectionId);
    if (idx === -1) {
      return { initialTrackIndex: 0, initialPositionSeconds: 0 };
    }
    return { initialTrackIndex: idx, initialPositionSeconds: position.positionSeconds };
  }, [positionLoaded, engineTracks, position]);

  const handlePositionChange = useCallback(
    (trackIndex: number, positionSeconds: number) => {
      const track = engineTracks[trackIndex];
      if (!track) return;
      persistPosition(track.id, positionSeconds);
    },
    [engineTracks, persistPosition],
  );

  const {
    currentTrackIndex,
    isPlaying,
    currentTime,
    duration,
    play,
    pause,
    seek,
    seekToTrack,
    setRate,
    setVolume,
  } = useAudioPlayerEngine({
    tracks: engineTracks,
    initialTrackIndex,
    initialPositionSeconds,
    onPositionChange: handlePositionChange,
  });

  // Local UI state.
  const [rate, setRateState] = useState(1);
  const [volume, setVolumeState] = useState(1);
  const [pendingGenerateIds, setPendingGenerateIds] = useState<Set<string>>(new Set());

  const handleVolumeChange = useCallback(
    (next: number) => {
      setVolumeState(next);
      setVolume(next);
    },
    [setVolume],
  );

  const handleRateChange = useCallback(
    (next: number) => {
      setRateState(next);
      setRate(next);
    },
    [setRate],
  );

  // Sleep timer pauses the engine on expiry.
  const sleep = useSleepTimer({ onExpire: pause });

  // Toggle play/pause.
  const togglePlay = useCallback(() => {
    if (isPlaying) pause();
    else void play();
  }, [isPlaying, play, pause]);

  const skipBackward = useCallback(() => seek(currentTime - 15), [currentTime, seek]);
  const skipForward = useCallback(() => seek(currentTime + 15), [currentTime, seek]);

  const goPrevTrack = useCallback(() => {
    if (currentTrackIndex > 0) void seekToTrack(currentTrackIndex - 1, isPlaying);
  }, [currentTrackIndex, isPlaying, seekToTrack]);

  const goNextTrack = useCallback(() => {
    if (currentTrackIndex < engineTracks.length - 1) {
      void seekToTrack(currentTrackIndex + 1, isPlaying);
    }
  }, [currentTrackIndex, engineTracks.length, isPlaying, seekToTrack]);

  // Map current engine track back to a sectionId (for highlight + persist).
  const currentSectionId = engineTracks[currentTrackIndex]?.id ?? null;

  // Tracklist → click on a track.
  const handleSelectTrack = useCallback(
    (sectionId: string) => {
      const idx = engineTracks.findIndex((t) => t.id === sectionId);
      if (idx >= 0) void seekToTrack(idx, true);
    },
    [engineTracks, seekToTrack],
  );

  // Tracklist → click "Vertonen" (generate audio) on a greyed track. Uses the exported helper
  // from useResolvedTracks → useExportSectionAudio.exportAudio. Realtime
  // updates flow back into `tracks[]` automatically once the job completes.
  const handleGenerate = useCallback(
    async (sectionId: string) => {
      if (pendingGenerateIds.has(sectionId)) return;
      setPendingGenerateIds((prev) => new Set(prev).add(sectionId));
      try {
        await exportAudio(sectionId);
      } catch {
        // useExportSectionAudio surfaces credit/network toasts itself.
        toast.error(t('common.errors.generic', 'Etwas ist schiefgelaufen'));
      } finally {
        // Drop the pending flag — the row stays "processing" via track.isProcessing
        // until the realtime update flips hasAudio.
        setPendingGenerateIds((prev) => {
          const next = new Set(prev);
          next.delete(sectionId);
          return next;
        });
      }
    },
    [exportAudio, pendingGenerateIds, t, toast],
  );

  // Silent offline auto-replace: when a section's audio is regenerated while it
  // was previously downloaded, re-fetch its new audio + update the manifest.
  // User opted in by downloading; we keep the cache in sync transparently.
  useOfflineAutoReplace({ bookId, tracks });

  // MediaSession — system-level controls.
  const activeTrackName = engineTracks[currentTrackIndex]?.name ?? '';
  useMediaSession({
    title: activeTrackName || bookTitle || t('player.title'),
    artist: bookTitle,
    isPlaying,
    onPlay: () => void play(),
    onPause: pause,
    onPrevTrack: currentTrackIndex > 0 ? goPrevTrack : undefined,
    onNextTrack:
      currentTrackIndex < engineTracks.length - 1 ? goNextTrack : undefined,
    onSeekBackward: (sec) => seek(currentTime - sec),
    onSeekForward: (sec) => seek(currentTime + sec),
  });

  // ── Render branches ──────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <ScreenLayout withHeader={false} withFooter={false}>
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-text-muted" />
        </div>
      </ScreenLayout>
    );
  }

  const hasNoAudioYet = playableTracks.length === 0;

  return (
    <ScreenLayout withHeader={false} withFooter={false} scrollable>
      <div className="min-h-screen flex flex-col bg-background">
        {/* Top bar */}
        <header className="flex items-center justify-between px-4 py-3 border-b border-border/40 gap-2">
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex items-center gap-1 text-xs tracking-[0.18em] uppercase text-text-muted hover:text-text-secondary"
          >
            <ChevronLeft className="w-4 h-4" />
            {t('player.back')}
          </button>
          <div className="text-xs tracking-widest uppercase text-text-muted font-bold hidden sm:block">
            {t('player.title')}
          </div>
          <DownloadButton
            bookId={bookId}
            title={bookTitle || t('player.title')}
            getSections={() =>
              tracks
                .filter((trk) => trk.hasAudio && trk.mediaRef && trk.contentHash)
                .map<DownloadSection>((trk) => ({
                  sectionId: trk.id,
                  mediaRef: trk.mediaRef!,
                  contentHash: trk.contentHash!,
                }))
            }
          />
        </header>

        <main className="flex-1 px-4 py-3 sm:py-10 max-w-2xl mx-auto w-full">
          {anyNeedsAuth && <PlayerAuthBanner />}

          {/* Cover */}
          <div className="mb-3 sm:mb-8">
            <PlayerCover
              book={bookForCover}
              illustrationMediaRef={illustrationMediaRef}
              fallbackImageUrl={miraFallbackUrl}
            />
          </div>

          {/* Title — omitted entirely when the book has no title (avoids
              showing a literal "…" placeholder under the cover). */}
          <div className="text-center mb-3 sm:mb-6">
            {bookTitle && (
              <h1 className="font-serif italic text-lg sm:text-3xl text-text-primary leading-tight line-clamp-2">
                {bookTitle}
              </h1>
            )}
            {activeTrackName && (
              <p className="text-xs sm:text-sm text-text-muted mt-1 sm:mt-2 line-clamp-1">{activeTrackName}</p>
            )}
            {engineTracks.length > 0 && currentTrackIndex >= 0 && (
              <p className="text-[10px] tracking-[0.2em] uppercase text-text-muted mt-1 sm:mt-1.5 font-semibold tabular-nums">
                {t('player.chapterCounter', {
                  current: currentTrackIndex + 1,
                  total: engineTracks.length,
                })}
              </p>
            )}
          </div>

          {/* Player or Empty State */}
          {hasNoAudioYet ? (
            <PlayerEmptyState
              isPending={pendingGenerateIds.size > 0}
              onGenerateFirst={() => {
                const first = tracks[0];
                if (first) void handleGenerate(first.id);
              }}
            />
          ) : (
            <>
              <PlayerProgressBar
                currentTime={currentTime}
                duration={duration}
                onSeek={seek}
                className="mb-3 sm:mb-6"
              />

              <div className="flex items-center justify-between gap-2 mb-6 sm:mb-10">
                <div className="w-10" />
                <PlayerControls
                  isPlaying={isPlaying}
                  canPlay={engineTracks.length > 0 && !anyNeedsAuth}
                  hasPreviousTrack={currentTrackIndex > 0}
                  hasNextTrack={currentTrackIndex < engineTracks.length - 1}
                  onTogglePlay={togglePlay}
                  onSkipBackward={skipBackward}
                  onSkipForward={skipForward}
                  onPreviousTrack={goPrevTrack}
                  onNextTrack={goNextTrack}
                />
                <PlayerMenu
                  rate={rate}
                  onRateChange={handleRateChange}
                  volume={volume}
                  onVolumeChange={handleVolumeChange}
                  sleepTimerActive={sleep.isActive}
                  sleepRemainingMs={sleep.remainingMs}
                  onSleepStart={sleep.start}
                  onSleepCancel={sleep.cancel}
                />
              </div>
            </>
          )}

          {/* Tracklist — always rendered, shows all chapters even when empty */}
          {tracks.length > 0 && (
            <section>
              <h2 className="text-xs font-bold uppercase tracking-widest text-text-muted mb-3">
                {t('player.tracklist.title')}
              </h2>
              <PlayerTracklist
                tracks={tracks}
                currentTrackId={currentSectionId}
                onSelectTrack={handleSelectTrack}
                onGenerate={(id) => void handleGenerate(id)}
                pendingSectionIds={pendingGenerateIds}
              />
            </section>
          )}
        </main>
      </div>
    </ScreenLayout>
  );
}
