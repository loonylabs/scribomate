/**
 * Tests for video clip persistence + restoration in the Timeline Editor.
 *
 * Covers the round-trip between `clipToData` (save) and `dataToVideoClip`
 * (restore), with focus on user-uploaded videos (gdriveFileId path) — see
 * fix/timeline-uploaded-video-playback for the original bug.
 */

import { describe, it, expect } from 'vitest';
import { clipToData, dataToVideoClip } from '@/components/shared/ExportStudio/TimelineEditor/utils/migration';
import type { VideoTimelineClip } from '@/components/shared/ExportStudio/TimelineEditor/TimelineEditor.types';
import type { TimelineClipData } from '@/shared/types/tti.animation.types';

function makeVideoClip(overrides: Partial<VideoTimelineClip> = {}): VideoTimelineClip {
  return {
    type: 'video',
    id: 'video-clip-1',
    momentId: 'm-1',
    sectionId: 'user-upload',
    startTime: 0,
    endTime: 8,
    duration: 8,
    videoUrl: 'blob:http://127.0.0.1:3000/abc',
    title: 'My Outro',
    videoSettings: {
      originalDuration: 8,
      trimStart: 0,
      trimEnd: 8,
      volume: 1,
      muted: false,
      playbackRate: 1,
    },
    ...overrides,
  };
}

describe('Timeline video clip migration — user-uploaded videos', () => {
  describe('clipToData (save)', () => {
    it('strips blob: URLs and persists only gdriveFileId when present', () => {
      const clip = makeVideoClip({
        videoUrl: 'blob:http://127.0.0.1:3000/abc',
        gdriveFileId: 'GDRIVE_FILE_ID_123',
      });

      const data = clipToData(clip);

      expect(data.type).toBe('video');
      expect(data.videoUrl).toBeUndefined();
      expect(data.videoGdriveFileId).toBe('GDRIVE_FILE_ID_123');
      expect(data.title).toBe('My Outro');
    });

    it('does not persist proxy URLs when gdriveFileId is the canonical source', () => {
      const clip = makeVideoClip({
        videoUrl: '/api/storage/proxy?id=GDRIVE_FILE_ID_123&provider=google_drive',
        gdriveFileId: 'GDRIVE_FILE_ID_123',
      });

      const data = clipToData(clip);

      expect(data.videoUrl).toBeUndefined();
      expect(data.videoGdriveFileId).toBe('GDRIVE_FILE_ID_123');
    });

    it('persists legacy proxy URL when no gdriveFileId is present', () => {
      const clip = makeVideoClip({
        videoUrl: '/api/storage/proxy?id=LEGACY_ID&provider=google_drive',
        gdriveFileId: undefined,
      });

      const data = clipToData(clip);

      expect(data.videoUrl).toBe('/api/storage/proxy?id=LEGACY_ID&provider=google_drive');
      expect(data.videoGdriveFileId).toBeUndefined();
    });
  });

  describe('dataToVideoClip (restore)', () => {
    function makeClipData(overrides: Partial<TimelineClipData> = {}): TimelineClipData {
      return {
        id: 'video-clip-1',
        momentId: 'm-1',
        sectionId: 'user-upload',
        startTime: 0,
        endTime: 8,
        animation: {
          startPosition: { x: 0, y: 0 },
          startScale: 1,
          endPosition: { x: 0, y: 0 },
          endScale: 1,
          preset: 'static',
          easing: 'linear',
        },
        type: 'video',
        title: 'My Outro',
        ...overrides,
      };
    }

    it('rebuilds proxy URL from videoGdriveFileId when videoUrl is absent', () => {
      const data = makeClipData({
        videoUrl: undefined,
        videoGdriveFileId: 'GDRIVE_FILE_ID_123',
      });

      const clip = dataToVideoClip(data, '', 'My Outro', 8);

      expect(clip.videoUrl).toBe('/api/storage/proxy?id=GDRIVE_FILE_ID_123&provider=google_drive');
      expect(clip.gdriveFileId).toBe('GDRIVE_FILE_ID_123');
      expect(clip.title).toBe('My Outro');
    });

    it('keeps the persisted videoUrl over the gdriveFileId rebuild (legacy data)', () => {
      const data = makeClipData({
        videoUrl: 'https://legacy.example.com/video.mp4',
        videoGdriveFileId: 'GDRIVE_FILE_ID_123',
      });

      const clip = dataToVideoClip(data, '', 'My Outro', 8);

      expect(clip.videoUrl).toBe('https://legacy.example.com/video.mp4');
    });

    it('falls back to the caller-provided URL when neither field is set', () => {
      const data = makeClipData({
        videoUrl: undefined,
        videoGdriveFileId: undefined,
      });

      const clip = dataToVideoClip(data, 'https://fallback.example.com/x.mp4', 'X', 5);

      expect(clip.videoUrl).toBe('https://fallback.example.com/x.mp4');
    });
  });

  describe('round-trip (save → restore preserves gdriveFileId)', () => {
    it('user-uploaded video survives a save+restore cycle without losing playable URL or title', () => {
      const initialClip = makeVideoClip({
        videoUrl: 'blob:http://127.0.0.1:3000/abc',
        gdriveFileId: 'GDRIVE_FILE_ID_123',
        title: 'abonniere gerne den Kanal outro',
      });

      const persisted = clipToData(initialClip);
      const restored = dataToVideoClip(
        persisted,
        '',
        persisted.title || 'Untitled',
        initialClip.videoSettings?.originalDuration ?? 8,
      );

      expect(restored.videoUrl).toBe('/api/storage/proxy?id=GDRIVE_FILE_ID_123&provider=google_drive');
      expect(restored.gdriveFileId).toBe('GDRIVE_FILE_ID_123');
      expect(restored.title).toBe('abonniere gerne den Kanal outro');
    });
  });
});
