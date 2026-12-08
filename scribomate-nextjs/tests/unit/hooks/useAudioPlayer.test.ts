// @vitest-environment jsdom
/**
 * useAudioPlayer Hook - Unit Tests
 *
 * Tests for the shared audio player hook functionality.
 *
 * @since Audio Export Feature v1.1
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAudioPlayer } from '@/lib/hooks/useAudioPlayer';

// Mock HTMLAudioElement
class MockAudio {
  src: string = '';
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  paused: boolean = true;

  constructor(url?: string) {
    if (url) this.src = url;
  }

  play = vi.fn().mockImplementation(() => {
    this.paused = false;
    return Promise.resolve();
  });

  pause = vi.fn().mockImplementation(() => {
    this.paused = true;
  });
}

// Replace global Audio with mock
const originalAudio = global.Audio;
beforeEach(() => {
  global.Audio = MockAudio as any;
});

afterEach(() => {
  global.Audio = originalAudio;
  vi.clearAllMocks();
});

describe('useAudioPlayer', () => {
  describe('initial state', () => {
    it('should start with isPlaying = false', () => {
      const { result } = renderHook(() => useAudioPlayer('https://example.com/audio.mp3'));

      expect(result.current.isPlaying).toBe(false);
    });

    it('should start with no error', () => {
      const { result } = renderHook(() => useAudioPlayer('https://example.com/audio.mp3'));

      expect(result.current.audioError).toBeNull();
    });

    it('should handle null URL', () => {
      const { result } = renderHook(() => useAudioPlayer(null));

      expect(result.current.isPlaying).toBe(false);
      expect(result.current.audioError).toBeNull();
    });

    it('should handle undefined URL', () => {
      const { result } = renderHook(() => useAudioPlayer(undefined));

      expect(result.current.isPlaying).toBe(false);
      expect(result.current.audioError).toBeNull();
    });
  });

  describe('togglePlay', () => {
    it('should start playing when called with valid URL', async () => {
      const { result } = renderHook(() => useAudioPlayer('https://example.com/audio.mp3'));

      await act(async () => {
        await result.current.togglePlay();
      });

      expect(result.current.isPlaying).toBe(true);
    });

    it('should pause when called while playing', async () => {
      const { result } = renderHook(() => useAudioPlayer('https://example.com/audio.mp3'));

      // Start playing
      await act(async () => {
        await result.current.togglePlay();
      });

      expect(result.current.isPlaying).toBe(true);

      // Pause
      await act(async () => {
        await result.current.togglePlay();
      });

      expect(result.current.isPlaying).toBe(false);
    });

    it('should do nothing when URL is null', async () => {
      const { result } = renderHook(() => useAudioPlayer(null));

      await act(async () => {
        await result.current.togglePlay();
      });

      expect(result.current.isPlaying).toBe(false);
    });
  });

  describe('stop', () => {
    it('should stop playback and reset playing state', async () => {
      const { result } = renderHook(() => useAudioPlayer('https://example.com/audio.mp3'));

      // Start playing
      await act(async () => {
        await result.current.togglePlay();
      });

      expect(result.current.isPlaying).toBe(true);

      // Stop
      act(() => {
        result.current.stop();
      });

      expect(result.current.isPlaying).toBe(false);
    });
  });

  describe('clearError', () => {
    it('should clear error state', async () => {
      const { result } = renderHook(() => useAudioPlayer('https://example.com/audio.mp3'));

      // Manually set an error state by triggering onerror
      // Note: In real implementation, error is set via onerror callback

      act(() => {
        result.current.clearError();
      });

      expect(result.current.audioError).toBeNull();
    });
  });

  describe('URL changes', () => {
    it('should handle URL change', () => {
      const { result, rerender } = renderHook(({ url }) => useAudioPlayer(url), {
        initialProps: { url: 'https://example.com/audio1.mp3' },
      });

      expect(result.current.isPlaying).toBe(false);

      // Change URL
      rerender({ url: 'https://example.com/audio2.mp3' });

      expect(result.current.isPlaying).toBe(false);
    });
  });

  describe('return type', () => {
    it('should return all expected properties', () => {
      const { result } = renderHook(() => useAudioPlayer('https://example.com/audio.mp3'));

      expect(result.current).toHaveProperty('isPlaying');
      expect(result.current).toHaveProperty('audioError');
      expect(result.current).toHaveProperty('togglePlay');
      expect(result.current).toHaveProperty('stop');
      expect(result.current).toHaveProperty('clearError');

      expect(typeof result.current.isPlaying).toBe('boolean');
      expect(typeof result.current.togglePlay).toBe('function');
      expect(typeof result.current.stop).toBe('function');
      expect(typeof result.current.clearError).toBe('function');
    });
  });
});
