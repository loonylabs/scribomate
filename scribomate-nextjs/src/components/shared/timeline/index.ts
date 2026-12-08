/**
 * Shared Timeline Module
 *
 * Reusable timeline components, hooks, and utilities shared across
 * timeline implementations (TimelineEditor, AudioTimeline, etc.)
 */

// Types
export type {
  TimelineState,
  TrackType,
  TimelineTrack,
  TimeRulerProps,
  RulerTick,
  PlayheadProps,
  ZoomControlsProps,
  TrackProps,
  TrackLabelProps,
  WaveformData,
  AudioSegment,
  FadeConfig,
  AudioEditData,
  AudioSource,
  AudioWaveformProps,
  AudioSegmentProps,
  SegmentSpeedControlProps,
  GapIndicatorProps,
} from './types';

// Components
export { Playhead } from './components/Playhead';
export { TimeRuler } from './components/TimeRuler';
export { ZoomControls } from './components/ZoomControls';
export { AudioWaveform } from './components/AudioWaveform';
export { AudioSegmentWaveform } from './components/AudioSegmentWaveform';
export type { AudioSegmentWaveformProps } from './components/AudioSegmentWaveform';
export { AudioSegmentClip } from './components/AudioSegmentClip';
export { SegmentSpeedControl } from './components/SegmentSpeedControl';
export { Track } from './components/Track';
export { TrackLabel } from './components/TrackLabel';

// Hooks
export { useTimelineState } from './hooks/useTimelineState';
export { useAudioAnalysis } from './hooks/useAudioAnalysis';
export type { UseAudioAnalysisProps, UseAudioAnalysisReturn } from './hooks/useAudioAnalysis';
export { useSegmentPlayback } from './hooks/useSegmentPlayback';
export { useAudioPlayback } from './hooks/useAudioPlayback';
export { useTimelineZoom } from './hooks/useTimelineZoom';

// Utils
export {
  formatTime,
  timeToPixels,
  pixelsToTime,
  getAdaptiveIntervals,
  generateRulerTicks,
  snapToFrame,
  clampTime,
  calculateTimelineWidth,
} from './utils/timeUtils';
export { playExclusive, stopAll } from './utils/timelineAudioManager';
export { TIMELINE_CONSTANTS, DEBUG_TIMELINE_LAYOUT } from './utils/constants';
