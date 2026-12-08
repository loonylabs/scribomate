'use client';

/**
 * useResolvedTracks — single-call orchestrator that produces the
 * audio-player's playlist for `/listen/[bookId]`.
 *
 * Combines:
 *   - `useExportSectionAudio(bookId)` → per-section audio metadata
 *     (sectionName, hasAudio, ttsAudio.audioDurationMs, mediaRef, activeJob)
 *   - `useGDriveMediaBatch(mediaRefs)` → resolves all GDrive blob URLs
 *     **directly from Google** (Zero Railway egress — same pattern as the
 *     Remotion live-player).
 *
 * Output: a single `ResolvedTrack[]` array where vertonized tracks have
 * `blobUrl` populated, and not-yet-vertonized ones are `null`/idle. Plus
 * a single `anyNeedsAuth` flag for the GDrive-reconnect banner (one
 * banner, not per-track — the user shouldn't be prompted N times).
 *
 * The orchestrator also passes through `exportAudio(sectionId)` so the
 * tracklist's "🎙 Vertonen" CTA can fire a TTS job for a greyed track.
 */

import { useMemo } from 'react';
import {
  useExportSectionAudio,
  type SectionAudioStatus,
} from '@/lib/hooks/useExportSectionAudio';
import { useGDriveMediaBatch } from '@/lib/hooks/media/useGDriveMediaBatch';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

// Re-export so consumers (DownloadButton, etc.) can import MediaRef without
// reaching into the storage internals.
export type { MediaRef };

export interface ResolvedTrack {
  /** Stable id (= sectionId — used for `tracks` keying + position-persist). */
  id: string;
  /** Display name (Chapter title). */
  name: string;
  /** True when audio has been generated for this section. */
  hasAudio: boolean;
  /** Resolved blob URL, or null when not yet vertonized / still loading. */
  blobUrl: string | null;
  /** MediaRef for the audio file — needed by the PWA download flow. Null when no audio. */
  mediaRef: MediaRef | null;
  /** Content-fingerprint (= ttsAudio.generatedAt) used by PWA auto-replace detection. */
  contentHash: string | null;
  /** Duration in seconds. 0 when not available. */
  duration: number;
  /** True when a background job is currently rendering audio for this section. */
  isProcessing: boolean;
  /** True when the cached audio was rendered against an earlier version of the section text. */
  contentChanged: boolean;
}

export interface UseResolvedTracksResult {
  /** Full playlist, in section order. Includes greyed tracks (`hasAudio === false`). */
  tracks: ResolvedTrack[];
  /** Subset where `hasAudio && blobUrl` — what the engine actually plays. */
  playableTracks: ResolvedTrack[];
  /** True until both the section-history fetch AND the blob-batch resolve have settled. */
  isLoading: boolean;
  /** Mirror of `useGDriveMediaBatch.anyNeedsAuth` — drives the one-banner UX. */
  anyNeedsAuth: boolean;
  /** Trigger TTS generation for a greyed track. */
  exportAudio: (sectionId: string) => Promise<string>;
}

function deriveDurationSeconds(section: SectionAudioStatus): number {
  const ms = section.ttsAudio?.audioDurationMs ?? section.lastExport?.audioDurationMs ?? 0;
  if (!ms || ms <= 0) return 0;
  return ms / 1000;
}

export function useResolvedTracks(bookId: string): UseResolvedTracksResult {
  const sectionsHook = useExportSectionAudio(bookId);

  // Collect the unique gdrive refs to feed to the batch hook. Keep a parallel
  // `Map<sectionId, MediaRef>` so we can pair urlMap back up by section later.
  const mediaRefs = useMemo<MediaRef[]>(() => {
    const refs: MediaRef[] = [];
    for (const s of sectionsHook.sections) {
      if (s.mediaRef && s.mediaRef.kind === 'gdrive') refs.push(s.mediaRef);
    }
    return refs;
  }, [sectionsHook.sections]);

  const batch = useGDriveMediaBatch(mediaRefs);

  const tracks = useMemo<ResolvedTrack[]>(() => {
    return sectionsHook.sections.map((s) => {
      const fileId = s.mediaRef?.kind === 'gdrive' ? s.mediaRef.fileId : null;
      const blobUrl = fileId ? batch.urlMap.get(fileId) ?? null : null;
      return {
        id: s.sectionId,
        name: s.sectionName,
        hasAudio: s.hasAudio,
        blobUrl,
        mediaRef: s.mediaRef,
        contentHash: s.ttsAudio?.generatedAt ?? null,
        duration: deriveDurationSeconds(s),
        isProcessing: s.activeJob != null,
        contentChanged: s.contentChanged,
      };
    });
  }, [sectionsHook.sections, batch.urlMap]);

  const playableTracks = useMemo<ResolvedTrack[]>(
    () => tracks.filter((t) => t.hasAudio && t.blobUrl != null),
    [tracks],
  );

  // "Loading" only while we genuinely have NOTHING to play. As soon as
  // any blob lands we unblock the page so the user can start the player
  // and listen to chapter 1 while the rest streams in parallel. The full
  // batch.allReady completion is no longer a gate — playableTracks grows
  // as urls arrive and the engine sees the new tracks via prop-change.
  const isLoading =
    sectionsHook.isChecking ||
    (mediaRefs.length > 0 && batch.urlMap.size === 0 && !batch.anyNeedsAuth);

  return {
    tracks,
    playableTracks,
    isLoading,
    anyNeedsAuth: batch.anyNeedsAuth,
    exportAudio: sectionsHook.exportAudio,
  };
}
