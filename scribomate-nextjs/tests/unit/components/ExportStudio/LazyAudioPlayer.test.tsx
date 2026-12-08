// @vitest-environment jsdom
/**
 * LazyAudioPlayer — render-state tests.
 *
 * Verifies the four discrete states surfaced by `useGDriveMedia`:
 * - `loading`   → spinner + label (not the subtle pulse-only skeleton from
 *                 `<GDriveAudio>` — we explicitly use `Loader2` so quick
 *                 loads stay visible)
 * - `ready`     → bare `<audio src={blobUrl} controls>` with no chrome
 * - `error`     → red box with retry button that triggers `retry()`
 * - `needsAuth` → ReconnectGDriveBanner (compact)
 *
 * The hook itself is mocked so we drive the state directly.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

const mockHookState = {
  blobUrl: null as string | null,
  state: 'loading' as 'idle' | 'loading' | 'ready' | 'needsAuth' | 'error',
  error: undefined as Error | undefined,
  retry: vi.fn(),
};

vi.mock('@/lib/hooks/media/useGDriveMedia', () => ({
  useGDriveMedia: () => mockHookState,
}));

// ReconnectGDriveBanner pulls from AuthContext — stub it
vi.mock('@/lib/contexts/AuthContext', () => ({
  useAuth: () => ({
    signInWithGoogle: vi.fn(),
    setGoogleAuthRequired: vi.fn(),
  }),
}));

import { LazyAudioPlayer } from '@/components/shared/ExportStudio/detail/LazyAudioPlayer';

const testRef: MediaRef = {
  kind: 'gdrive',
  fileId: 'test-file',
  cachePolicy: 'mutable-short',
};

beforeEach(() => {
  mockHookState.blobUrl = null;
  mockHookState.state = 'loading';
  mockHookState.error = undefined;
  mockHookState.retry = vi.fn();
});

describe('LazyAudioPlayer', () => {
  it('renders nothing when mediaRef is null', () => {
    const { container } = render(<LazyAudioPlayer mediaRef={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders spinner + label while loading (not just a pulse skeleton)', () => {
    mockHookState.state = 'loading';
    const { container } = render(<LazyAudioPlayer mediaRef={testRef} />);

    const status = container.querySelector('[role="status"]');
    expect(status).not.toBeNull();
    // Loader2 from lucide-react renders as svg with class `animate-spin`
    expect(status?.querySelector('svg.animate-spin')).not.toBeNull();
    // Loading label is shown so the user sees *something* even on quick loads
    expect(screen.getByText(/Audio wird geladen/)).toBeInTheDocument();
    // No bleed-through wrapper around an <audio> tag
    expect(container.querySelector('audio')).toBeNull();
  });

  it('renders bare <audio controls> with the blob URL when ready', () => {
    mockHookState.state = 'ready';
    mockHookState.blobUrl = 'blob:audio-ready';
    const { container } = render(<LazyAudioPlayer mediaRef={testRef} />);

    const audio = container.querySelector('audio');
    expect(audio).not.toBeNull();
    expect(audio?.getAttribute('src')).toBe('blob:audio-ready');
    expect(audio?.hasAttribute('controls')).toBe(true);
    // No tinted wrapper around the ready-state player
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('renders error box with retry that calls retry()', () => {
    mockHookState.state = 'error';
    mockHookState.error = new Error('fetch failed');
    render(<LazyAudioPlayer mediaRef={testRef} />);

    expect(screen.getByText(/Audio konnte nicht geladen werden/)).toBeInTheDocument();
    const retryBtn = screen.getByText(/Erneut versuchen/);
    fireEvent.click(retryBtn);
    expect(mockHookState.retry).toHaveBeenCalledTimes(1);
  });

  it('renders ReconnectGDriveBanner when state is needsAuth', () => {
    mockHookState.state = 'needsAuth';
    render(<LazyAudioPlayer mediaRef={testRef} />);
    // Banner copy lives in the compact banner variant
    expect(screen.getByText(/abgelaufen/)).toBeInTheDocument();
  });
});
