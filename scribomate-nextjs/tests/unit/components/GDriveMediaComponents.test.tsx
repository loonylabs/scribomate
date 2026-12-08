// @vitest-environment jsdom
/**
 * GDriveAudio / GDriveVideo / GDriveImage (MediaRef variant) / ReconnectGDriveBanner
 * — render-state tests.
 *
 * Verifies the skeleton / error / needsAuth / ready state machinery. The
 * underlying `useGDriveMedia` is mocked so we can drive state directly.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

// ---------------- mocks ----------------

const mockHookState = {
  blobUrl: null as string | null,
  state: 'loading' as 'idle' | 'loading' | 'ready' | 'needsAuth' | 'error',
  error: undefined as Error | undefined,
  retry: vi.fn(),
};

vi.mock('@/lib/hooks/media/useGDriveMedia', () => ({
  useGDriveMedia: () => mockHookState,
}));

// ReconnectGDriveBanner uses useAuth + signInWithGoogle — stub it
vi.mock('@/lib/contexts/AuthContext', () => ({
  useAuth: () => ({
    signInWithGoogle: vi.fn(),
    setGoogleAuthRequired: vi.fn(),
  }),
}));

import { GDriveAudio } from '@/components/shared/GDriveAudio';
import { GDriveVideo } from '@/components/shared/GDriveVideo';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { ReconnectGDriveBanner } from '@/components/shared/ReconnectGDriveBanner';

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

// ---------------- GDriveAudio ----------------

describe('GDriveAudio', () => {
  it('renders null when mediaRef is null', () => {
    const { container } = render(<GDriveAudio mediaRef={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders skeleton while loading', () => {
    mockHookState.state = 'loading';
    const { container } = render(<GDriveAudio mediaRef={testRef} />);
    const el = container.querySelector('[role="status"]');
    expect(el).not.toBeNull();
    expect(el?.className).toContain('animate-pulse');
    expect(container.querySelector('audio')).toBeNull();
  });

  it('renders <audio> with blob URL when ready', () => {
    mockHookState.state = 'ready';
    mockHookState.blobUrl = 'blob:ready';
    const { container } = render(<GDriveAudio mediaRef={testRef} controls />);
    const audio = container.querySelector('audio');
    expect(audio).not.toBeNull();
    expect(audio?.getAttribute('src')).toBe('blob:ready');
  });

  it('renders ReconnectGDriveBanner when needsAuth', () => {
    mockHookState.state = 'needsAuth';
    render(<GDriveAudio mediaRef={testRef} />);
    expect(screen.getByText(/Neu verbinden/)).toBeInTheDocument();
  });

  it('renders error with retry button and calls retry on click', () => {
    mockHookState.state = 'error';
    mockHookState.error = new Error('fetch failed');
    render(<GDriveAudio mediaRef={testRef} />);

    const button = screen.getByText(/Erneut versuchen/);
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(mockHookState.retry).toHaveBeenCalled();
  });
});

// ---------------- GDriveVideo ----------------

describe('GDriveVideo', () => {
  it('renders <video> with blob URL when ready', () => {
    mockHookState.state = 'ready';
    mockHookState.blobUrl = 'blob:video-ready';
    const { container } = render(<GDriveVideo mediaRef={testRef} controls />);
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.getAttribute('src')).toBe('blob:video-ready');
  });

  it('renders skeleton during loading', () => {
    mockHookState.state = 'loading';
    const { container } = render(<GDriveVideo mediaRef={testRef} />);
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('[role="status"]')).not.toBeNull();
  });

  it('renders banner on needsAuth', () => {
    mockHookState.state = 'needsAuth';
    render(<GDriveVideo mediaRef={testRef} />);
    expect(screen.getByText(/Neu verbinden/)).toBeInTheDocument();
  });
});

// ---------------- GDriveImage (MediaRef variant) ----------------

describe('GDriveImage (MediaRef variant)', () => {
  it('renders <img> with blob URL when ready', () => {
    mockHookState.state = 'ready';
    mockHookState.blobUrl = 'blob:image-ready';
    const { container } = render(<GDriveImage mediaRef={testRef} alt="test" />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe('blob:image-ready');
  });

  it('renders skeleton during loading', () => {
    mockHookState.state = 'loading';
    const { container } = render(<GDriveImage mediaRef={testRef} alt="t" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[role="status"]')).not.toBeNull();
  });

  it('renders error with retry on failure', () => {
    mockHookState.state = 'error';
    mockHookState.error = new Error('image boom');
    render(<GDriveImage mediaRef={testRef} alt="t" />);
    expect(screen.getByText(/Erneut versuchen/)).toBeInTheDocument();
  });

  it('renders banner on needsAuth', () => {
    mockHookState.state = 'needsAuth';
    render(<GDriveImage mediaRef={testRef} alt="t" />);
    expect(screen.getByText(/Neu verbinden/)).toBeInTheDocument();
  });

  it('renders null when mediaRef is null', () => {
    const { container } = render(<GDriveImage mediaRef={null} alt="t" />);
    expect(container.firstChild).toBeNull();
  });
});

// ---------------- ReconnectGDriveBanner ----------------

describe('ReconnectGDriveBanner', () => {
  it('renders the full variant with title and reconnect button', () => {
    render(<ReconnectGDriveBanner />);
    expect(screen.getByText(/Google Drive-Verbindung fehlt/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Neu verbinden/ })).toBeInTheDocument();
  });

  it('renders the compact variant inline', () => {
    const { container } = render(<ReconnectGDriveBanner compact />);
    expect(screen.getByText(/abgelaufen/)).toBeInTheDocument();
    // Compact has no full-variant title
    expect(screen.queryByText(/Google Drive-Verbindung fehlt/)).toBeNull();
    // Outer wrapper should be a small flex row (not the p-6 full variant)
    const root = container.firstChild as HTMLElement;
    expect(root.className).toContain('px-3');
  });

  it('invokes custom onReconnect handler when provided', () => {
    const onReconnect = vi.fn();
    render(<ReconnectGDriveBanner onReconnect={onReconnect} />);
    fireEvent.click(screen.getByRole('button', { name: /Neu verbinden/ }));
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });
});
