/**
 * Tests for SFX/Music clip persistence + restoration in the Timeline Editor.
 *
 * Covers the round-trip between `clipToData` (save) and `dataToSFXClip` /
 * `dataToMusicClip` (restore), with focus on user-uploaded audio
 * (gdriveFileId path). Mirrors the video-clip pattern from
 * `videoClipMigration.test.ts`.
 */

import { describe, it, expect } from 'vitest';
import {
  clipToData,
  dataToSFXClip,
  dataToMusicClip,
} from '@/components/shared/ExportStudio/TimelineEditor/utils/migration';
import type {
  SFXTimelineClip,
  MusicTimelineClip,
} from '@/components/shared/ExportStudio/TimelineEditor/TimelineEditor.types';
import type { TimelineClipData } from '@/shared/types/tti.animation.types';

function makeSFXClip(overrides: Partial<SFXTimelineClip> = {}): SFXTimelineClip {
  return {
    type: 'sfx',
    id: 'sfx-clip-1',
    startTime: 0,
    endTime: 3,
    duration: 3,
    title: 'My Boom',
    sfxUrl: 'blob:http://127.0.0.1:3000/abc',
    category: 'user',
    volume: 1,
    playbackRate: 1,
    ...overrides,
  };
}

function makeMusicClip(overrides: Partial<MusicTimelineClip> = {}): MusicTimelineClip {
  return {
    type: 'music',
    id: 'music-clip-1',
    startTime: 0,
    endTime: 30,
    duration: 30,
    title: 'My Track',
    musicUrl: 'blob:http://127.0.0.1:3000/xyz',
    category: 'user',
    volume: 0.5,
    playbackRate: 1,
    ...overrides,
  };
}

function makeClipData(overrides: Partial<TimelineClipData>): TimelineClipData {
  return {
    id: 'clip-1',
    momentId: '',
    sectionId: '',
    startTime: 0,
    endTime: 3,
    animation: {
      startPosition: { x: 0, y: 0 },
      startScale: 1,
      endPosition: { x: 0, y: 0 },
      endScale: 1,
      preset: 'static',
      easing: 'linear',
    },
    ...overrides,
  };
}

describe('Timeline SFX clip migration — user-uploaded audio', () => {
  describe('clipToData (save)', () => {
    it('strips blob: URLs and persists only sfxGdriveFileId when present', () => {
      const clip = makeSFXClip({
        sfxUrl: 'blob:http://127.0.0.1:3000/abc',
        gdriveFileId: 'GDRIVE_AUDIO_ID',
      });

      const data = clipToData(clip);

      expect(data.type).toBe('sfx');
      expect(data.sfxUrl).toBeUndefined();
      expect(data.sfxGdriveFileId).toBe('GDRIVE_AUDIO_ID');
      expect(data.title).toBe('My Boom');
    });

    it('persists stock sfxUrl when no gdriveFileId is set', () => {
      const clip = makeSFXClip({
        sfxUrl: 'https://supabase.example.com/storage/v1/object/public/sound-effects/impacts/boom.mp3',
        gdriveFileId: undefined,
        category: 'impacts',
      });

      const data = clipToData(clip);

      expect(data.sfxUrl).toContain('boom.mp3');
      expect(data.sfxGdriveFileId).toBeUndefined();
    });
  });

  describe('dataToSFXClip (restore)', () => {
    it('restores sfxGdriveFileId so waveform pipeline can find the audio after reload', () => {
      const data = makeClipData({
        type: 'sfx',
        sfxGdriveFileId: 'GDRIVE_AUDIO_ID',
        title: 'My Boom',
      });

      const clip = dataToSFXClip(data, '', 'My Boom', 'user');

      expect(clip.gdriveFileId).toBe('GDRIVE_AUDIO_ID');
      expect(clip.sfxUrl).toBe('');
    });

    it('omits gdriveFileId field for stock SFX clips (no field in persisted data)', () => {
      const data = makeClipData({
        type: 'sfx',
        sfxUrl: 'https://supabase.example.com/sound-effects/boom.mp3',
      });

      const clip = dataToSFXClip(data, 'https://supabase.example.com/sound-effects/boom.mp3', 'Boom', 'impacts');

      expect(clip.gdriveFileId).toBeUndefined();
      expect(clip.sfxUrl).toBe('https://supabase.example.com/sound-effects/boom.mp3');
    });
  });

  describe('round-trip (save → restore preserves gdriveFileId)', () => {
    it('user-uploaded SFX survives a save+restore cycle so the waveform reappears', () => {
      const initial = makeSFXClip({
        sfxUrl: 'blob:http://127.0.0.1:3000/abc',
        gdriveFileId: 'GDRIVE_AUDIO_ID',
        title: 'My uploaded sfx',
      });

      const persisted = clipToData(initial);
      const restored = dataToSFXClip(
        persisted,
        persisted.sfxUrl ?? '',
        persisted.title ?? 'Untitled',
        persisted.category ?? 'user',
      );

      expect(restored.gdriveFileId).toBe('GDRIVE_AUDIO_ID');
      expect(restored.title).toBe('My uploaded sfx');
    });

    it('preserves sourceOffset across save+restore so split / left-trim survives reload', () => {
      const initial = makeSFXClip({
        sfxUrl: 'blob:http://127.0.0.1:3000/abc',
        gdriveFileId: 'GDRIVE_AUDIO_ID',
        sourceOffset: 1.75, // right half after split at t=1.75s in source
      });

      const persisted = clipToData(initial);
      expect(persisted.sfxSourceOffset).toBe(1.75);

      const restored = dataToSFXClip(persisted, '', 'Restored', 'user');
      expect(restored.sourceOffset).toBe(1.75);
    });
  });
});

describe('Timeline Music clip migration — user-uploaded audio', () => {
  describe('clipToData (save)', () => {
    it('strips blob: URLs and persists only musicGdriveFileId when present', () => {
      const clip = makeMusicClip({
        musicUrl: 'blob:http://127.0.0.1:3000/xyz',
        gdriveFileId: 'GDRIVE_MUSIC_ID',
      });

      const data = clipToData(clip);

      expect(data.type).toBe('music');
      expect(data.musicUrl).toBeUndefined();
      expect(data.musicGdriveFileId).toBe('GDRIVE_MUSIC_ID');
    });
  });

  describe('round-trip', () => {
    it('user-uploaded music survives save+restore', () => {
      const initial = makeMusicClip({
        musicUrl: 'blob:http://127.0.0.1:3000/xyz',
        gdriveFileId: 'GDRIVE_MUSIC_ID',
      });

      const persisted = clipToData(initial);
      const restored = dataToMusicClip(
        persisted,
        persisted.musicUrl ?? '',
        persisted.title ?? 'Untitled',
        persisted.category ?? 'user',
      );

      expect(restored.gdriveFileId).toBe('GDRIVE_MUSIC_ID');
    });

    it('preserves sourceOffset across save+restore for music clips', () => {
      const initial = makeMusicClip({
        musicUrl: 'blob:http://127.0.0.1:3000/xyz',
        gdriveFileId: 'GDRIVE_MUSIC_ID',
        sourceOffset: 12.5,
      });

      const persisted = clipToData(initial);
      expect(persisted.musicSourceOffset).toBe(12.5);

      const restored = dataToMusicClip(persisted, '', 'Restored', 'user');
      expect(restored.sourceOffset).toBe(12.5);
    });
  });
});
