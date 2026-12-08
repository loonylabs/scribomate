// @vitest-environment jsdom
/**
 * useListeningPosition — Unit Tests
 *
 * Covers:
 *   - mount-fetch loads the saved position
 *   - mount-fetch with no row → position stays null, isLoaded flips
 *   - persist() throttle: rapid calls collapse to one PUT with the latest value
 *   - persist() drops calls with values equal to the last successfully sent write
 *   - unmount flushes pending value via navigator.sendBeacon
 *
 * Timer strategy: tests that exercise the throttle use fake timers locally
 * (inside the test) to avoid clashing with @testing-library's waitFor (which
 * polls on a real setInterval). The GET-fetch tests use real timers + waitFor.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

import { useListeningPosition } from '@/lib/hooks/listen/useListeningPosition';

const BOOK_ID = 'book-abc';
const URL = `/api/books/${BOOK_ID}/listening-position`;

function jsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    json: async () => body,
  } as unknown as Response;
}

describe('useListeningPosition', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let sendBeaconMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    sendBeaconMock = vi.fn(() => true);
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(navigator, 'sendBeacon', {
      configurable: true,
      writable: true,
      value: sendBeaconMock,
    });
    // jsdom's Blob lacks .text() / .arrayBuffer() in this env. Override the
    // global Blob with a minimal stand-in that exposes its first-part string
    // verbatim — the production code only ever stores a single JSON-string
    // part, so this is faithful for our assertion needs.
    class TestBlob {
      readonly _text: string;
      readonly type: string;
      constructor(parts: BlobPart[], opts: { type?: string } = {}) {
        this._text = String(parts[0] ?? '');
        this.type = opts.type ?? '';
      }
      async text() {
        return this._text;
      }
    }
    vi.stubGlobal('Blob', TestBlob);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('loads the saved position on mount', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: {
          position: {
            sectionId: 'sec-1',
            positionSeconds: 42,
            updatedAt: '2026-05-25T10:00:00Z',
          },
        },
      }),
    );

    const { result } = renderHook(() => useListeningPosition(BOOK_ID));

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.position).toEqual({
      sectionId: 'sec-1',
      positionSeconds: 42,
      updatedAt: '2026-05-25T10:00:00Z',
    });
    expect(fetchMock).toHaveBeenCalledWith(URL, expect.objectContaining({ credentials: 'same-origin' }));
  });

  it('handles "no row yet" — position stays null', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { position: null } }));

    const { result } = renderHook(() => useListeningPosition(BOOK_ID));

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.position).toBeNull();
  });

  it('coalesces rapid persist() calls into a single PUT with the latest value', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { position: null } }));
    const { result } = renderHook(() => useListeningPosition(BOOK_ID));
    await waitFor(() => expect(result.current.isLoaded).toBe(true));

    // Switch to fake timers AFTER the mount-fetch has settled.
    vi.useFakeTimers();
    fetchMock.mockClear();
    fetchMock.mockResolvedValue(jsonResponse({ data: { saved: true } }));

    act(() => result.current.persist('sec-1', 10));
    act(() => result.current.persist('sec-1', 20));
    act(() => result.current.persist('sec-1', 30));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe(URL);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ sectionId: 'sec-1', positionSeconds: 30 });
  });

  it('drops persist() calls whose value equals the last sent write', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { position: null } }));
    const { result } = renderHook(() => useListeningPosition(BOOK_ID));
    await waitFor(() => expect(result.current.isLoaded).toBe(true));

    vi.useFakeTimers();
    fetchMock.mockClear();
    fetchMock.mockResolvedValue(jsonResponse({ data: { saved: true } }));

    act(() => result.current.persist('sec-1', 100));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Same value again — should be dropped.
    act(() => result.current.persist('sec-1', 100));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('flushes pending value via navigator.sendBeacon on unmount', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { position: null } }));
    const { result, unmount } = renderHook(() => useListeningPosition(BOOK_ID));
    await waitFor(() => expect(result.current.isLoaded).toBe(true));

    vi.useFakeTimers();
    fetchMock.mockClear();
    fetchMock.mockResolvedValue(jsonResponse({ data: { saved: true } }));

    // First PUT drains.
    act(() => result.current.persist('sec-1', 50));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Schedule another PUT, then unmount before throttle fires.
    act(() => result.current.persist('sec-1', 75));
    unmount();

    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
    const [beaconUrl, beaconBody] = sendBeaconMock.mock.calls[0];
    expect(beaconUrl).toBe(URL);
    const text = await (beaconBody as Blob).text();
    expect(JSON.parse(text)).toEqual({ sectionId: 'sec-1', positionSeconds: 75 });
  });
});
