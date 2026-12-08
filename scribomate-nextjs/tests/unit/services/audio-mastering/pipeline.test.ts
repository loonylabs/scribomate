/**
 * Unit tests for the masterAudio public API surface.
 *
 * No real ffmpeg calls — these only assert input validation, version
 * constant format, and the filter-chain composition helper. Real pipeline
 * runs are exercised via the CLI script (`scripts/master-audio-test.ts`).
 */

import { describe, it, expect } from 'vitest';
import { MASTERING_VERSION } from '@/lib/services/audio-mastering';
import { MasteringError } from '@/lib/services/audio-mastering/types';
// `masterAudio` lives in pipeline.ts (server-only); the barrel deliberately
// does not re-export it. Import the buffer-validation entry point and the
// chain builder directly.
import { masterAudio, buildFilterChain } from '@/lib/services/audio-mastering/pipeline';
import { MASTERING_PROFILES } from '@/lib/services/audio-mastering/profiles.config';

describe('masterAudio — input validation', () => {
  it('throws MasteringError for buffers smaller than 1024 bytes', async () => {
    await expect(masterAudio(Buffer.alloc(100), 'tts-narration')).rejects.toThrow(
      MasteringError,
    );
  });

  it('throws MasteringError for empty buffer', async () => {
    await expect(masterAudio(Buffer.alloc(0), 'tts-narration')).rejects.toThrow(
      MasteringError,
    );
  });

  it('throws MasteringError for non-Buffer input', async () => {
    // Cast to bypass TS — we want to verify the runtime guard.
    await expect(
      masterAudio('not a buffer' as unknown as Buffer, 'tts-narration'),
    ).rejects.toThrow(MasteringError);
  });
});

describe('MASTERING_VERSION', () => {
  it('is exported as a string', () => {
    expect(typeof MASTERING_VERSION).toBe('string');
  });

  it('matches semantic version format vX.Y', () => {
    expect(MASTERING_VERSION).toMatch(/^v\d+\.\d+$/);
  });
});

describe('MasteringError', () => {
  it('preserves cause and name', () => {
    const cause = new Error('underlying ffmpeg crash');
    const err = new MasteringError('wrap', cause);
    expect(err.name).toBe('MasteringError');
    expect(err.message).toBe('wrap');
    expect(err.cause).toBe(cause);
  });
});

describe('buildFilterChain', () => {
  it('contains the minimal TTS chain (HighPass + Compressor + Loudnorm), no Denoise / De-Esser / LowPass', () => {
    const chain = buildFilterChain(
      MASTERING_PROFILES['tts-narration'],
      'loudnorm=I=-16:TP=-1.5:LRA=9:print_format=json',
    );
    expect(chain).toContain('highpass=f=60');
    expect(chain).toContain('acompressor=threshold=-22dB');
    expect(chain).toContain('loudnorm=I=-16');
    expect(chain).not.toContain('lowpass=');
    expect(chain).not.toContain('afftdn=');
    expect(chain).not.toContain('deesser=');
  });

  it('contains the full chain for user-upload (Denoise + De-Esser + Compressor + Loudnorm)', () => {
    const chain = buildFilterChain(
      MASTERING_PROFILES['user-upload'],
      'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json',
    );
    expect(chain).toContain('highpass=f=100');
    expect(chain).toContain('afftdn=nr=20');
    expect(chain).toContain('deesser=');
    expect(chain).toContain('acompressor=');
    expect(chain).not.toContain('lowpass='); // even user-upload skips LowPass after the tuning revision
  });

  it('joins steps with commas (ffmpeg filter graph syntax)', () => {
    const chain = buildFilterChain(
      MASTERING_PROFILES['tts-narration'],
      'loudnorm=I=-16:TP=-1.5:LRA=9:print_format=json',
    );
    // tts-narration: highpass + compressor + loudnorm = 3 segments
    expect(chain.split(',').length).toBe(3);
  });

  it('produces deterministic output for identical settings', () => {
    const a = buildFilterChain(
      MASTERING_PROFILES['tts-dialog'],
      'loudnorm=I=-16:TP=-1.5:LRA=7:print_format=json',
    );
    const b = buildFilterChain(
      MASTERING_PROFILES['tts-dialog'],
      'loudnorm=I=-16:TP=-1.5:LRA=7:print_format=json',
    );
    expect(a).toBe(b);
  });
});
