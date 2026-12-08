// @vitest-environment jsdom
/**
 * useAudioPlayerEngine — Unit Tests
 *
 * jsdom's HTMLAudioElement is a hollow stub (no real playback). We instead
 * stub the global `Audio` constructor with a minimal fake that supports the
 * shape the engine touches: play/pause, src, currentTime, duration, event
 * dispatching, playbackRate. Tests then drive the engine by dispatching
 * fake events (timeupdate, ended) at controlled points.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

import {
  useAudioPlayerEngine,
  type AudioTrack,
} from '@/lib/hooks/listen/useAudioPlayerEngine';

// ── Fake HTMLAudioElement ────────────────────────────────────────────────

class FakeAudio extends EventTarget {
  src = '';
  currentTime = 0;
  duration = 0;
  preload: 'none' | 'metadata' | 'auto' = 'metadata';
  playbackRate = 1;
  paused = true;
  static instances: FakeAudio[] = [];

  constructor() {
    super();
    FakeAudio.instances.push(this);
  }

  async play(): Promise<void> {
    this.paused = false;
    this.dispatchEvent(new Event('play'));
  }
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
  load(): void {
    /* no-op */
  }
  removeAttribute(_attr: string): void {
    if (_attr === 'src') this.src = '';
  }

  // Helpers for tests:
  emitTimeUpdate(t: number, d?: number) {
    this.currentTime = t;
    if (d !== undefined) this.duration = d;
    this.dispatchEvent(new Event('timeupdate'));
  }
  emitEnded() {
    this.dispatchEvent(new Event('ended'));
  }
  emitLoadedMetadata(d: number) {
    this.duration = d;
    this.dispatchEvent(new Event('loadedmetadata'));
  }
}

// ── Test setup ───────────────────────────────────────────────────────────

const tracks: AudioTrack[] = [
  { id: 't1', name: 'Track 1', blobUrl: 'blob:t1', duration: 100 },
  { id: 't2', name: 'Track 2', blobUrl: 'blob:t2', duration: 50 },
  { id: 't3', name: 'Track 3', blobUrl: 'blob:t3', duration: 25 },
];

describe('useAudioPlayerEngine', () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    vi.stubGlobal('Audio', FakeAudio);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the initial track into the first audio element on mount', async () => {
    const { result } = renderHook(() => useAudioPlayerEngine({ tracks }));

    await waitFor(() => expect(result.current.currentTrackIndex).toBe(0));
    expect(FakeAudio.instances).toHaveLength(2);
    expect(FakeAudio.instances[0].src).toBe('blob:t1');
    // Track 2 isn't preloaded yet (we haven't crossed the 80% threshold).
    expect(FakeAudio.instances[1].src).toBe('');
    expect(result.current.totalDuration).toBe(175);
  });

  it('respects initialTrackIndex + initialPositionSeconds', async () => {
    const { result } = renderHook(() =>
      useAudioPlayerEngine({ tracks, initialTrackIndex: 1, initialPositionSeconds: 30 }),
    );

    await waitFor(() => expect(result.current.currentTrackIndex).toBe(1));
    expect(FakeAudio.instances[0].src).toBe('blob:t2');
    expect(FakeAudio.instances[0].currentTime).toBe(30);
  });

  it('play() and pause() flip isPlaying', async () => {
    const { result } = renderHook(() => useAudioPlayerEngine({ tracks }));
    await waitFor(() => expect(result.current.currentTrackIndex).toBe(0));

    await act(async () => {
      await result.current.play();
    });
    expect(result.current.isPlaying).toBe(true);

    act(() => result.current.pause());
    expect(result.current.isPlaying).toBe(false);
  });

  it('preloads the next track once timeupdate crosses 80% of duration', async () => {
    const { result } = renderHook(() => useAudioPlayerEngine({ tracks }));
    await waitFor(() => expect(result.current.currentTrackIndex).toBe(0));

    const active = FakeAudio.instances[0];
    const next = FakeAudio.instances[1];

    // 70% — no preload yet.
    act(() => active.emitTimeUpdate(70, 100));
    expect(next.src).toBe('');

    // 85% — preload kicks in.
    act(() => active.emitTimeUpdate(85, 100));
    expect(next.src).toBe('blob:t2');
    expect(next.preload).toBe('auto');
  });

  it('gapless-switches to the next track when active fires ended', async () => {
    const onTrackChange = vi.fn();
    const { result } = renderHook(() =>
      useAudioPlayerEngine({ tracks, onTrackChange }),
    );
    await waitFor(() => expect(result.current.currentTrackIndex).toBe(0));

    const a0 = FakeAudio.instances[0];

    // Cross 80% to preload, then end.
    act(() => a0.emitTimeUpdate(81, 100));
    await act(async () => {
      a0.emitEnded();
      // microtask flush — advanceToNext fires play() which is awaited
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.currentTrackIndex).toBe(1);
    expect(onTrackChange).toHaveBeenCalledWith(1);
    // The previously-inactive element is now active and playing.
    expect(FakeAudio.instances[1].paused).toBe(false);
  });

  it('seek(seconds) updates currentTime on the active element', async () => {
    const { result } = renderHook(() => useAudioPlayerEngine({ tracks }));
    await waitFor(() => expect(result.current.currentTrackIndex).toBe(0));

    act(() => result.current.seek(42));
    expect(FakeAudio.instances[0].currentTime).toBe(42);
    expect(result.current.currentTime).toBe(42);

    // Negative clamps to 0.
    act(() => result.current.seek(-10));
    expect(FakeAudio.instances[0].currentTime).toBe(0);
  });

  it('seekToTrack(index) switches the active audio and notifies onTrackChange', async () => {
    const onTrackChange = vi.fn();
    const { result } = renderHook(() => useAudioPlayerEngine({ tracks, onTrackChange }));
    await waitFor(() => expect(result.current.currentTrackIndex).toBe(0));

    await act(async () => {
      await result.current.seekToTrack(2, true);
    });

    expect(result.current.currentTrackIndex).toBe(2);
    expect(FakeAudio.instances[0].src).toBe('blob:t3');
    expect(onTrackChange).toHaveBeenCalledWith(2);
  });

  it('setRate() applies playbackRate to both audio elements', async () => {
    const { result } = renderHook(() => useAudioPlayerEngine({ tracks }));
    await waitFor(() => expect(result.current.currentTrackIndex).toBe(0));

    act(() => result.current.setRate(1.5));
    expect(FakeAudio.instances[0].playbackRate).toBe(1.5);
    expect(FakeAudio.instances[1].playbackRate).toBe(1.5);
  });

  it('reports position updates ~once per integer second', async () => {
    const onPositionChange = vi.fn();
    const { result } = renderHook(() => useAudioPlayerEngine({ tracks, onPositionChange }));
    await waitFor(() => expect(result.current.currentTrackIndex).toBe(0));

    const a0 = FakeAudio.instances[0];

    act(() => a0.emitTimeUpdate(1.2, 100));
    act(() => a0.emitTimeUpdate(1.5, 100));
    act(() => a0.emitTimeUpdate(1.9, 100));
    act(() => a0.emitTimeUpdate(2.1, 100));

    // 1.2, 1.5, 1.9 all map to Math.floor=1 → one report. 2.1 → second report.
    expect(onPositionChange).toHaveBeenCalledTimes(2);
    expect(onPositionChange).toHaveBeenNthCalledWith(1, 0, 1);
    expect(onPositionChange).toHaveBeenNthCalledWith(2, 0, 2);
  });

  it('stops at the end when the last track ends', async () => {
    const { result } = renderHook(() => useAudioPlayerEngine({ tracks }));
    await waitFor(() => expect(result.current.currentTrackIndex).toBe(0));

    // Force-jump to last track.
    await act(async () => {
      await result.current.seekToTrack(2, false);
    });
    expect(result.current.currentTrackIndex).toBe(2);

    const active = FakeAudio.instances[result.current.currentTrackIndex >= 0 ? 0 : 1];
    // Determine which audio is active by which has the last-track src.
    const last = FakeAudio.instances.find((a) => a.src === 'blob:t3')!;
    expect(last).toBeDefined();
    await act(async () => {
      last.emitEnded();
      await Promise.resolve();
    });
    expect(result.current.isPlaying).toBe(false);
    expect(result.current.currentTrackIndex).toBe(2); // stays on last
  });
});
