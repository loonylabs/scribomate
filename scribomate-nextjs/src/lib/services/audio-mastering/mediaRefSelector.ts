/**
 * MediaRef + version helpers for the Audio Mastering UI.
 *
 * Centralises the two decisions the player and the master button need:
 *
 *  1. Which storage path do we play? (mastered if present, else original)
 *  2. Is the user's mastered file behind the current pipeline version?
 *
 * Both helpers are pure — they take a `SectionTranslationTTS` and return
 * either a `MediaRef` or a boolean. No hooks, no IO.
 */

import type { MediaRef } from '@/lib/storage/mediaRef.types';
import type { SectionTranslationTTS } from '@/shared/types/translation.types';
import { CACHE_POLICIES } from '@/lib/storage/cachePolicy.config';
import { MASTERING_VERSION } from './version';

/**
 * Resolve the playable audio source for a section translation:
 *  - mastered file if both `masteredStoragePath` and the original exist
 *  - otherwise the original `storagePath`
 *  - `null` when there is no audio at all
 *
 * Both legs use `mutable-short` cache policy. The mastered file may be
 * regenerated on a pipeline bump and the original may be re-rendered, so
 * neither is safe to cache long-term.
 */
export function pickPlayableMediaRef(
  ttsAudio: SectionTranslationTTS | null | undefined,
): MediaRef | null {
  if (!ttsAudio?.storagePath && !ttsAudio?.masteredStoragePath) return null;

  const mastered = ttsAudio?.masteredStoragePath;
  if (mastered) {
    return {
      kind: 'gdrive',
      fileId: extractFileId(mastered),
      cachePolicy: CACHE_POLICIES['audio-master'],
    };
  }

  return {
    kind: 'gdrive',
    fileId: extractFileId(ttsAudio!.storagePath),
    cachePolicy: CACHE_POLICIES['section-audio'],
  };
}

/**
 * Returns `true` when a mastered file exists but was produced by an older
 * pipeline version than the one currently shipped. Drives the
 * "Re-Master verfügbar" ("re-master available") UI state.
 */
export function isReMasterAvailable(
  ttsAudio: SectionTranslationTTS | null | undefined,
): boolean {
  if (!ttsAudio?.masteredStoragePath || !ttsAudio.masteringVersion) return false;
  return compareVersions(ttsAudio.masteringVersion, MASTERING_VERSION) < 0;
}

/**
 * Naïve `vX.Y` semantic-version compare.
 *
 * Returns:
 *  - `-1` if `a < b`
 *  -  `0` if equal
 *  -  `1` if `a > b`
 *
 * Format must match `^v\d+\.\d+$` (enforced by `MASTERING_VERSION`).
 * Unparseable inputs sort as `0` rather than throwing — keeps the UI calm
 * if a future row contains a string from a newer schema.
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  return 0;
}

/**
 * Build the matched pair of MediaRefs needed by the A/B compare player.
 * Returns `{ original, mastered }` with each leg being either
 * a `MediaRef` (with the right cache policy) or `null` when the file is
 * missing.
 */
export function pickComparePair(
  ttsAudio: SectionTranslationTTS | null | undefined,
): { original: MediaRef | null; mastered: MediaRef | null } {
  return {
    original: ttsAudio?.storagePath
      ? {
          kind: 'gdrive',
          fileId: extractFileId(ttsAudio.storagePath),
          cachePolicy: CACHE_POLICIES['section-audio'],
        }
      : null,
    mastered: ttsAudio?.masteredStoragePath
      ? {
          kind: 'gdrive',
          fileId: extractFileId(ttsAudio.masteredStoragePath),
          cachePolicy: CACHE_POLICIES['audio-master'],
        }
      : null,
  };
}

// ─────────────────────────────────────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────────────────────────────────────

function parseVersion(v: string): { major: number; minor: number } | null {
  const m = v.match(/^v(\d+)\.(\d+)$/);
  if (!m) return null;
  const major = parseInt(m[1], 10);
  const minor = parseInt(m[2], 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return null;
  return { major, minor };
}

/**
 * Legacy storagePath rows persisted full proxy URLs (`/api/storage/proxy?id=…`)
 * instead of bare GDrive fileIds. Strip those down to the bare id so the
 * `<GDriveAudio>` blob loader can resolve them. Pure noop for already-bare ids.
 */
function extractFileId(storagePath: string): string {
  if (!storagePath.includes('/api/storage/proxy?')) return storagePath;
  const m = storagePath.match(/[?&]id=([^&]+)/);
  return m ? m[1] : storagePath;
}
