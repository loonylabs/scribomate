'use client';

import { useMemo } from 'react';
import type {
  StoryScene,
  SceneSFX,
  SceneMusic,
  SceneOverlay,
  SectionAudioTrack,
} from '@/remotion/types';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { useGDriveMediaBatch } from '@/lib/hooks/media/useGDriveMediaBatch';

export interface RemotionAssetResolutionInput {
  scenes: StoryScene[];
  sectionAudioTracks?: SectionAudioTrack[];
  sfxTracks?: SceneSFX[];
  musicTracks?: SceneMusic[];
  overlayTracks?: SceneOverlay[];
}

export interface RemotionAssetResolutionResult {
  /** `true` while any asset is still being fetched. Gate the `<Player>` on `!allReady`. */
  allReady: boolean;
  /** `true` when the user has no GDrive token — show reconnect UI instead of the Player. */
  anyNeedsAuth: boolean;
  /** Per-fileId errors from the batch hook (for instrumentation / retry). */
  errors: Map<string, Error>;
  /** Progress info for the loading overlay. */
  progress: { loaded: number; total: number };
  /** Scenes with every URL rewritten to its resolved blob URL. */
  resolvedScenes: StoryScene[];
  /** Tracks rewritten to resolved blob URLs. */
  resolvedSectionAudioTracks?: SectionAudioTrack[];
  resolvedSfxTracks?: SceneSFX[];
  resolvedMusicTracks?: SceneMusic[];
  resolvedOverlayTracks?: SceneOverlay[];
}

/**
 * Central asset-resolution for the Remotion Live-Player.
 *
 * Collects every URL that the browser-side Remotion composition will fetch
 * (scene main image/audio, per-scene item list, section-audio, SFX, music,
 * overlays) and runs them through `useGDriveMediaBatch`. The hook returns
 * the same scenes/tracks with URLs replaced by blob URLs, plus an
 * `allReady` gate that the caller uses to block the `<Player>` from
 * mounting prematurely.
 *
 * This closes the "overlay gap" (R1 in the egress analysis): overlay URLs
 * are included in the batch just like audio URLs, so `<AnimatedOverlay>`
 * never receives a raw proxy URL in the first place.
 *
 * Non-GDrive URLs (Supabase public, external, `blob:`, `data:`) are passed
 * through unchanged — `mediaRefFromProxyUrl` returns `null` for those and
 * we keep the original string.
 */
export function useRemotionAssetResolution(
  input: RemotionAssetResolutionInput,
): RemotionAssetResolutionResult {
  const { scenes, sectionAudioTracks, sfxTracks, musicTracks, overlayTracks } = input;

  // Step 1 — collect every URL + the corresponding export-type so cache-policy
  // stays accurate. Dedup is handled by `useGDriveMediaBatch` via the shared
  // blob cache.
  const refs = useMemo<MediaRef[]>(() => {
    const out: MediaRef[] = [];
    const push = (url: string | undefined | null, exportType: 'section-audio' | 'audio-asset-sfx' | 'audio-asset-music' | 'section-image' | 'moment-video') => {
      if (!url) return;
      const ref = mediaRefFromProxyUrl(url, exportType);
      if (ref) out.push(ref);
    };
    for (const scene of scenes) {
      push(scene.imageUrl, 'section-image');
      push(scene.audioUrl, 'section-audio');
      if (scene.items) {
        for (const item of scene.items) {
          push(item.url, item.type === 'video' ? 'moment-video' : 'section-image');
        }
      }
      if (scene.images) {
        for (const img of scene.images) push(img.url, 'section-image');
      }
    }
    for (const t of sectionAudioTracks ?? []) push(t.audioUrl, 'section-audio');
    for (const t of sfxTracks ?? []) push(t.url, 'audio-asset-sfx');
    for (const t of musicTracks ?? []) push(t.url, 'audio-asset-music');
    for (const t of overlayTracks ?? []) push(t.url, 'section-image');
    return out;
  }, [scenes, sectionAudioTracks, sfxTracks, musicTracks, overlayTracks]);

  const { urlMap, allReady, errors, anyNeedsAuth, progress } = useGDriveMediaBatch(refs);

  // Step 2 — substitute resolved blob URLs. The helper uses the proxy-URL
  // as the lookup key (via its embedded fileId) so we need to re-extract
  // the fileId each time. Non-proxy URLs fall through unchanged.
  const resolve = (url: string | undefined | null): string => {
    if (!url) return url ?? '';
    const ref = mediaRefFromProxyUrl(url, 'section-image'); // cache-policy is irrelevant for lookup
    if (!ref) return url;
    return urlMap.get(ref.fileId) ?? url;
  };

  const resolvedScenes = useMemo<StoryScene[]>(() => {
    if (!allReady && urlMap.size === 0) return scenes;
    return scenes.map((scene) => ({
      ...scene,
      imageUrl: resolve(scene.imageUrl),
      audioUrl: resolve(scene.audioUrl),
      items: scene.items?.map((item) => ({ ...item, url: resolve(item.url) })),
      images: scene.images?.map((img) => ({ ...img, url: resolve(img.url) })),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes, urlMap, allReady]);

  const resolvedSectionAudioTracks = useMemo(
    () => sectionAudioTracks?.map((t) => ({ ...t, audioUrl: resolve(t.audioUrl) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sectionAudioTracks, urlMap],
  );
  const resolvedSfxTracks = useMemo(
    () => sfxTracks?.map((t) => ({ ...t, url: resolve(t.url) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sfxTracks, urlMap],
  );
  const resolvedMusicTracks = useMemo(
    () => musicTracks?.map((t) => ({ ...t, url: resolve(t.url) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [musicTracks, urlMap],
  );
  const resolvedOverlayTracks = useMemo(
    () => overlayTracks?.map((t) => ({ ...t, url: resolve(t.url) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [overlayTracks, urlMap],
  );

  return {
    allReady,
    anyNeedsAuth,
    errors,
    progress,
    resolvedScenes,
    resolvedSectionAudioTracks,
    resolvedSfxTracks,
    resolvedMusicTracks,
    resolvedOverlayTracks,
  };
}
