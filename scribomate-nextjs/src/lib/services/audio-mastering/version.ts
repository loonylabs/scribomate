/**
 * Mastering pipeline version marker.
 *
 * Lives in its own file (no fs/child_process dependencies) so it can be
 * imported by client components without dragging the ffmpeg pipeline into
 * the browser bundle. `pipeline.ts` (server-only) and `mediaRefSelector.ts`
 * (UI-side, version-compare logic) both import from here.
 *
 * Bumped on hearing-relevant tuning changes — the mastering UI compares this
 * against `ttsAudio.masteringVersion` to drive the "Re-Master verfügbar"
 * ("re-master available") state.
 *
 * Format: `vX.Y` (strict — patch versions are intentionally not used so a
 * bug fix without audible impact does NOT trigger a re-master prompt).
 *
 * Split out of pipeline.ts for client-safe import.
 */

export const MASTERING_VERSION = 'v1.0';
