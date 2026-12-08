// @vitest-environment jsdom
/**
 * Render-logic tests for `<AudioComparePlayer />`.
 *
 * The Web Audio API itself (AudioContext, decodeAudioData,
 * AudioBufferSourceNode) is browser-only and not present in jsdom — this
 * suite covers the four render paths the parent components depend on:
 *
 *   1. null props → returns null (no DOM)
 *   2. media still loading → skeleton placeholder
 *   3. media error → error banner
 *   4. needs-auth → reconnect hint
 *
 * The "decoded happy-path" requires a real AudioContext and is verified
 * manually in the browser (see Story AM04 Manual QA).
 *
 * @since AM04 (A/B Compare Player)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

// Mock i18n with sensible fallbacks.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

// Mock useGDriveMedia so we can drive states from the test.
const useGDriveMediaMock = vi.fn();
vi.mock('@/lib/hooks/media/useGDriveMedia', () => ({
  useGDriveMedia: (ref: MediaRef | null) => useGDriveMediaMock(ref),
}));

import { AudioComparePlayer } from '@/components/shared/AudioMastering/AudioComparePlayer';

const ORIG_REF: MediaRef = { kind: 'gdrive', fileId: 'orig-id', cachePolicy: 'mutable-short' };
const MAST_REF: MediaRef = { kind: 'gdrive', fileId: 'mast-id', cachePolicy: 'mutable-short' };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('<AudioComparePlayer />', () => {
  it('returns nothing when originalRef is null', () => {
    useGDriveMediaMock.mockReturnValue({ state: 'idle', blobUrl: null, retry: vi.fn() });
    const { container } = render(
      <AudioComparePlayer originalRef={null} masteredRef={MAST_REF} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('returns nothing when masteredRef is null', () => {
    useGDriveMediaMock.mockReturnValue({ state: 'idle', blobUrl: null, retry: vi.fn() });
    const { container } = render(
      <AudioComparePlayer originalRef={ORIG_REF} masteredRef={null} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows the loading skeleton while either blob is still resolving', () => {
    useGDriveMediaMock
      .mockReturnValueOnce({ state: 'loading', blobUrl: null, retry: vi.fn() })
      .mockReturnValueOnce({ state: 'ready', blobUrl: 'blob:fake', retry: vi.fn() });
    render(<AudioComparePlayer originalRef={ORIG_REF} masteredRef={MAST_REF} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('shows the error banner when one of the blobs failed to load', () => {
    useGDriveMediaMock
      .mockReturnValueOnce({ state: 'error', blobUrl: null, retry: vi.fn(), error: new Error('boom') })
      .mockReturnValueOnce({ state: 'ready', blobUrl: 'blob:fake', retry: vi.fn() });
    render(<AudioComparePlayer originalRef={ORIG_REF} masteredRef={MAST_REF} />);
    // Mock returns the German fallback text from the component.
    expect(screen.getByText(/Vergleich konnte nicht geladen werden/i)).toBeInTheDocument();
  });

  it('shows the needs-auth banner when GDrive token is missing', () => {
    useGDriveMediaMock
      .mockReturnValueOnce({ state: 'needsAuth', blobUrl: null, retry: vi.fn() })
      .mockReturnValueOnce({ state: 'ready', blobUrl: 'blob:fake', retry: vi.fn() });
    render(<AudioComparePlayer originalRef={ORIG_REF} masteredRef={MAST_REF} />);
    expect(screen.getByText(/Google Drive verbinden/i)).toBeInTheDocument();
  });
});
