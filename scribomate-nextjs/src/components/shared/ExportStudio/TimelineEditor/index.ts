/**
 * Timeline Editor Module
 *
 * Exports for the Timeline Video Editor.
 * Story 1: Foundation
 * Story 2: Image Track
 * Story 3: TTS Track
 * Story 4: Animation System
 * Story 5: Layout Enhancements
 * Story 6: Video Clip Support
 */

// Main component
export { TimelineEditor } from './TimelineEditor';
export { TimelineEditorModal } from './TimelineEditorModal';
export type { TimelineEditorModalProps } from './TimelineEditorModal';

// Types - Story 1 Foundation
export type {
  TimelineState,
  TimelineTrack,
  TrackType,
  TimeRulerProps,
  PlayheadProps,
  ZoomControlsProps,
  TrackProps,
  TrackLabelProps,
  TimelineEditorProps,
  PlayerRef,
  RulerTick,
} from './TimelineEditor.types';

// Types - Story 2 Image Track + Story 6 Video Clip Support + Music Track
export type {
  ClipType,
  TimelineClip,
  ImageTimelineClip,
  VideoTimelineClip,
  MusicTimelineClip,
  ClipAnimation,
  VideoClipSettings,
  AnimationPreset,
  EasingType,
  Position2D,
  FadeConfig,
  SplitClipResult,
  ClipTrackState,
  ImageTrackState, // Deprecated alias
  ClipTrackProps,
  ImageTrackProps, // Deprecated alias
  BaseClipProps,
  ImageClipProps,
  VideoClipProps,
  ClipResizeHandleProps,
  ClipContextMenuProps,
  ClipThumbnailProps,
  VideoClipEditorProps,
  AudioSettings,
  AudioClipEditorProps,
} from './TimelineEditor.types';

// Type guards - Story 6 + Audio clips
export {
  isImageClip,
  isVideoClip,
  isSFXClip,
  isMusicClip,
  isAudioClip,
  getClipMediaUrl,
  getAudioClipUrl,
  migrateLegacyClip,
} from './TimelineEditor.types';

// Types - Story 3 TTS Track (Multi-Section Support)
export type {
  WaveformData,
  SilenceDetectionOptions,
  AudioSegment,
  AudioEditData,
  AudioSource,
  TTSTrackState,
  TTSTrackProps,
  AudioWaveformProps,
  AudioSegmentProps,
  GapIndicatorProps,
  SegmentSpeedControlProps,
} from './TimelineEditor.types';

// Types - Story 4 Animation System
export type {
  AnimationPresetConfig,
  ClipAnimationEditorProps,
  PositionPickerProps,
  ScaleSliderProps,
  PresetSelectorProps,
  EasingSelectorProps,
  AutoLinkToggleProps,
} from './TimelineEditor.types';

// Hooks - Story 1
export { useTimelineState } from './hooks/useTimelineState';
export { usePlayheadSync } from './hooks/usePlayheadSync';

// Hooks - Story 2
export { useImageTrack } from './hooks/useImageTrack';
export type { UseImageTrackProps, UseImageTrackReturn } from './hooks/useImageTrack';

// Hooks - Story 3 TTS Track (Multi-Section Support)
export { useAudioAnalysis } from './hooks/useAudioAnalysis';
export type { UseAudioAnalysisProps, UseAudioAnalysisReturn } from './hooks/useAudioAnalysis';
export { useTTSTrack } from './hooks/useTTSTrack';
export type { UseTTSTrackProps, UseTTSTrackReturn } from './hooks/useTTSTrack';
export { useMultiAudioAnalysis } from './hooks/useMultiAudioAnalysis';
export type { UseMultiAudioAnalysisProps, UseMultiAudioAnalysisReturn } from './hooks/useMultiAudioAnalysis';
export { useMultiSectionTTS } from './hooks/useMultiSectionTTS';
export type { UseMultiSectionTTSProps, UseMultiSectionTTSReturn } from './hooks/useMultiSectionTTS';
export { useMultiSilenceDetection } from './hooks/useMultiSilenceDetection';
export type { UseMultiSilenceDetectionProps } from './hooks/useMultiSilenceDetection';

// Hooks - Story 4 Animation System
export { useClipAnimation } from './hooks/useClipAnimation';
export type { UseClipAnimationProps, UseClipAnimationReturn } from './hooks/useClipAnimation';

// Hooks - Story 5 Persistence & Scene Generation
export { useTimelinePersistence } from './hooks/useTimelinePersistence';
export type { UseTimelinePersistenceProps, UseTimelinePersistenceReturn } from './hooks/useTimelinePersistence';
export { useTimelineScenes } from './hooks/useTimelineScenes';
export type { UseTimelinescenesInput, UseTimelinescenesReturn } from './hooks/useTimelineScenes';

// Components - Story 2 + Story 6 (for external use if needed)
export { ImageTrack } from './components/ImageTrack';
export { ImageClip } from './components/ImageClip';
export { ClipTrack } from './components/ClipTrack';
export { VideoClip } from './components/VideoClip';
export { VideoClipEditor } from './components/VideoClipEditor';
export { VideoPickerModal } from './components/VideoPickerModal';
export type { AvailableVideo } from './components/VideoPickerModal';
export { ImagePickerModal } from './components/ImagePickerModal';
export type { AvailableMoment } from './components/ImagePickerModal';

// Components - Audio Track (unified SFX + Music)
export { AudioTrack } from './components/AudioTrack';
export type { AudioTrackProps, AudioTrackConfig } from './components/AudioTrack';
export { AudioClip, SFX_CLIP_CONFIG, MUSIC_CLIP_CONFIG } from './components/AudioClip';
export type { AudioClipProps, AudioClipConfig } from './components/AudioClip';
export { AudioClipEditor } from './components/AudioClipEditor';
export { SFXPickerModal } from './components/SFXPickerModal';
export { MusicPickerModal } from './components/MusicPickerModal';

// Components - Story 3 TTS Track
export { TTSTrack } from './components/TTSTrack';
export { AudioWaveform } from './components/AudioWaveform';
export { AudioSegmentClip } from './components/AudioSegmentClip';
export { GapIndicator } from './components/GapIndicator';
export { SegmentSpeedControl } from './components/SegmentSpeedControl';

// Components - Story 4 Animation System
export { ClipAnimationEditor } from './components/ClipAnimationEditor';
export { PositionPicker } from './components/PositionPicker';
export { ScaleSlider } from './components/ScaleSlider';
export { PresetSelector } from './components/PresetSelector';
export { EasingSelector } from './components/EasingSelector';
export { AutoLinkToggle } from './components/AutoLinkToggle';

// Components - Story 5 UI Enhancements
export { TrackResizeHandle } from './components/TrackResizeHandle';

// Utils - Story 1
export {
  formatTime,
  timeToPixels,
  pixelsToTime,
  generateRulerTicks,
  snapToFrame,
  clampTime,
  calculateTimelineWidth,
} from './utils/timeUtils';

// Utils - Story 2 + Story 6 (Video Clip Support)
export {
  momentLayoutToClips,
  createClipFromMoment,
  createVideoClipFromMoment,
  createVideoClip,
  calculateTotalDuration,
  findClipGaps,
} from './utils/clipTransform';
export type { TransformInput } from './utils/clipTransform';

// Config - Story 6 Clip Registry
export {
  CLIP_TYPE_CONFIG,
  DEFAULT_VIDEO_SETTINGS,
  getDefaultVideoSettings,
  getClipTypeConfig,
  getClipConfig,
  getMinDuration,
  supportsKenBurns,
  clipHasAudio,
  canTrimClip,
  getClipAccentColor,
  getClipIcon,
  getClipEditorType,
} from './config/clipRegistry';
export type { ClipTypeConfig, ClipEditorType } from './config/clipRegistry';

export { TIMELINE_CONSTANTS, DEFAULT_TRACKS } from './utils/constants';

// Config - Story 4 Animation System
export {
  ANIMATION_PRESETS,
  getPresetById,
  applyPreset,
  DEFAULT_ANIMATION,
  SCALE_CONSTRAINTS,
  EASING_OPTIONS,
  TRANSITION_OPTIONS,
  TRANSITION_CONSTRAINTS,
} from './config/animationPresets';

// Utils - Story 5 Migration & Persistence + Story 6 Video Support
export {
  TIMELINE_SCHEMA_VERSION,
  migrateToTimelineFormat,
  clipToData,
  dataToClip,
  dataToVideoClip,
  dataToSFXClip,
  dataToMusicClip,
  dataToOverlayClip,
  dataToTextOverlayClip,
  transitionToData,
  segmentsToAudioEditData,
  createTimelineLayoutData,
  extractStoragePath,
} from './utils/migration';
