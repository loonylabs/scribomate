/**
 * Legacy voice-assignment module.
 *
 * Most exports were removed in the Multi-Voice V2 clean-cut (2026-04-17).
 * Canonical home for voice types is `@/lib/voice/types`.
 *
 * What remains:
 * - `voiceAssignment.hash.ts` — djb2 content hashing for stale detection
 *   (used by parse route and segment editor)
 * - `audioTimeline.types.ts` — still used by the video timeline hook
 *   (`src/components/shared/timeline/hooks/useAudioPlayback.ts`)
 */

export { computeContentHash, isStale } from './voiceAssignment.hash';
export type {
  VoiceAudio,
  AudioTimelineSegment,
  AudioTimelineData,
} from './audioTimeline.types';
export {
  getSegmentEffectiveDuration,
  getSegmentTimelineEnd,
  buildVoiceKey,
  parseVoiceKey,
} from './audioTimeline.types';
