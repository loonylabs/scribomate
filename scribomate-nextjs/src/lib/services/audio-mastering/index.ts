/**
 * Audio Mastering Service — CLIENT-SAFE public surface.
 *
 * Exports profile metadata, the version marker, and the UI-side helpers.
 * Does NOT re-export `masterAudio` — that pulls `fs/promises` +
 * `child_process` from `pipeline.ts` which would crash the browser bundle.
 *
 * Server-side callers (the `audio-master/initiate` API route, the CLI
 * tuning script) import `masterAudio` directly from `./pipeline`.
 *
 * Usage (client + server):
 * ```ts
 * import { MASTERING_VERSION, isReMasterAvailable } from '@/lib/services/audio-mastering';
 * import type { MasteringProfile } from '@/lib/services/audio-mastering';
 * ```
 *
 * Usage (server-only):
 * ```ts
 * import { masterAudio } from '@/lib/services/audio-mastering/pipeline';
 * ```
 *
 * @since AM01 (Audio Mastering Foundation)
 */

export { MASTERING_VERSION } from './version';
export {
  MASTERING_PROFILES,
  defaultProfileForSource,
  isMasteringProfile,
} from './profiles.config';
export type { ProfileSettings } from './profiles.config';
export {
  MasteringError,
} from './types';
export type {
  MasteringProfile,
  MasteringHints,
  MasteringMeasurement,
  MasteringResult,
} from './types';
export {
  pickPlayableMediaRef,
  pickComparePair,
  isReMasterAvailable,
  compareVersions,
} from './mediaRefSelector';
