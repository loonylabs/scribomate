// @vitest-environment jsdom
/**
 * useWhiteboardStoryFlow Hook Unit Tests
 *
 * The hook derives `whiteboardStory` from `bookData.book.whiteboardStoryConfig` +
 * `cnt_book_sections` (via `loadWhiteboardStoryBook`). It is no longer stored in
 * session_data.
 *
 * Tested behavior:
 * - Initial idle state when no bookData/bookId.
 * - Hydrates from book_data once generatedAt is set.
 * - Re-hydrates when generatedAt changes (regenerate case — the primary regression guard).
 * - `resetStory()` clears to idle.
 * - `updateLocalSection()` performs optimistic section update.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useWhiteboardStoryFlow } from '@/components/whiteboard/WhiteboardStoryFlow/hooks/useWhiteboardStoryFlow';

const mockLoadWhiteboardStoryBook = vi.fn();
vi.mock('@/lib/services/whiteboardStory.service', () => ({
  loadWhiteboardStoryBook: (...args: unknown[]) => mockLoadWhiteboardStoryBook(...args),
}));

const sessionRef: { current: { linkedBookId?: string } | null } = { current: null };
vi.mock('@/lib/contexts/WhiteboardSessionContext', () => ({
  useWhiteboardSession: () => ({ session: sessionRef.current }),
}));

const bookDataRef: { current: { book?: { whiteboardStoryConfig?: { generatedAt?: string } } } | null } = {
  current: null,
};
vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: () => ({ data: bookDataRef.current }),
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

const BOOK_ID = 'book-xyz';

const makeCompletedResult = (sectionCount: number, title: string, generatedAt: string) => ({
  type: 'completed' as const,
  config: {
    sectionCount,
    sectionDensity: 'standard' as const,
    concept: {
      title,
      sections: Array.from({ length: sectionCount }, (_, i) => ({ index: i, title: `S${i}`, outline: '' })),
    },
    generatedAt,
  },
  sections: Array.from({ length: sectionCount }, (_, i) => ({
    index: i,
    title: `S${i}`,
    content: `content-${i}`,
    wordCount: 1,
  })),
});

describe('useWhiteboardStoryFlow', () => {
  beforeEach(() => {
    mockLoadWhiteboardStoryBook.mockReset();
    sessionRef.current = null;
    bookDataRef.current = null;
  });

  it('returns idle state when no bookId is linked', async () => {
    sessionRef.current = {};
    bookDataRef.current = null;
    const { result } = renderHook(() => useWhiteboardStoryFlow());
    await new Promise((r) => setTimeout(r, 10));
    expect(result.current.whiteboardStory).toEqual({ status: 'idle' });
    expect(mockLoadWhiteboardStoryBook).not.toHaveBeenCalled();
  });

  it('returns idle state when book_data has no whiteboardStoryConfig.generatedAt', async () => {
    sessionRef.current = { linkedBookId: BOOK_ID };
    bookDataRef.current = { book: {} };
    const { result } = renderHook(() => useWhiteboardStoryFlow());
    await new Promise((r) => setTimeout(r, 10));
    expect(result.current.whiteboardStory).toEqual({ status: 'idle' });
    expect(mockLoadWhiteboardStoryBook).not.toHaveBeenCalled();
  });

  it('hydrates from book_data when generatedAt is set', async () => {
    sessionRef.current = { linkedBookId: BOOK_ID };
    bookDataRef.current = { book: { whiteboardStoryConfig: { generatedAt: '2026-04-13T10:00:00Z' } } };
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce(makeCompletedResult(4, 'First', '2026-04-13T10:00:00Z'));

    const { result } = renderHook(() => useWhiteboardStoryFlow());

    await waitFor(() => expect(result.current.whiteboardStory.status).toBe('complete'));
    expect(result.current.whiteboardStory).toMatchObject({
      sectionCount: 4,
      concept: { title: 'First' },
    });
    expect(result.current.whiteboardStory.generatedSections).toHaveLength(4);
  });

  it('re-hydrates when generatedAt changes (regenerate regression guard)', async () => {
    sessionRef.current = { linkedBookId: BOOK_ID };
    bookDataRef.current = { book: { whiteboardStoryConfig: { generatedAt: '2026-04-13T10:00:00Z' } } };
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce(makeCompletedResult(4, 'First', '2026-04-13T10:00:00Z'));

    const { result, rerender } = renderHook(() => useWhiteboardStoryFlow());

    await waitFor(() => expect(result.current.whiteboardStory.concept?.title).toBe('First'));

    // Regenerate: bookData's whiteboardStoryConfig.generatedAt changes — simulate by mutating the
    // referenced object and forcing a rerender, so the effect re-runs with the new key.
    bookDataRef.current = { book: { whiteboardStoryConfig: { generatedAt: '2026-04-13T11:00:00Z' } } };
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce(makeCompletedResult(1, 'Fresh', '2026-04-13T11:00:00Z'));
    rerender();

    await waitFor(() => expect(result.current.whiteboardStory.concept?.title).toBe('Fresh'));
    expect(result.current.whiteboardStory.sectionCount).toBe(1);
    expect(result.current.whiteboardStory.generatedSections).toHaveLength(1);
    expect(mockLoadWhiteboardStoryBook).toHaveBeenCalledTimes(2);
  });

  it('resetStory() clears state to idle', async () => {
    sessionRef.current = { linkedBookId: BOOK_ID };
    bookDataRef.current = { book: { whiteboardStoryConfig: { generatedAt: '2026-04-13T10:00:00Z' } } };
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce(makeCompletedResult(2, 'Title', '2026-04-13T10:00:00Z'));

    const { result } = renderHook(() => useWhiteboardStoryFlow());
    await waitFor(() => expect(result.current.whiteboardStory.status).toBe('complete'));

    act(() => result.current.resetStory());
    expect(result.current.whiteboardStory).toEqual({ status: 'idle' });
  });

  it('reloadFromBook() re-fetches even when generatedAt is unchanged (race with section-writing phase)', async () => {
    // Pipeline writes whiteboardStoryConfig (with generatedAt) in the story phase BEFORE
    // sections land in cnt_book_sections (section-writing phase). If the hook fires during
    // that window, loadWhiteboardStoryBook returns 'new' (no sections) and state stays idle.
    // reloadFromBook() must bypass the dep check and re-fetch to pick up the late sections.
    sessionRef.current = { linkedBookId: BOOK_ID };
    bookDataRef.current = { book: { whiteboardStoryConfig: { generatedAt: '2026-04-13T10:00:00Z' } } };
    // First call (via mount effect): sections not yet written → returns 'new'
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce({ type: 'new' as const });

    const { result } = renderHook(() => useWhiteboardStoryFlow());
    await waitFor(() => expect(mockLoadWhiteboardStoryBook).toHaveBeenCalledTimes(1));
    expect(result.current.whiteboardStory).toEqual({ status: 'idle' });

    // Sections now landed in DB — explicit reload picks them up
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce(makeCompletedResult(1, 'Late', '2026-04-13T10:00:00Z'));

    await act(async () => {
      await result.current.reloadFromBook();
    });

    expect(mockLoadWhiteboardStoryBook).toHaveBeenCalledTimes(2);
    expect(result.current.whiteboardStory.status).toBe('complete');
    expect(result.current.whiteboardStory.concept?.title).toBe('Late');
  });

  it('re-loads when section-title-renamed event fires for the linked book', async () => {
    sessionRef.current = { linkedBookId: BOOK_ID };
    bookDataRef.current = { book: { whiteboardStoryConfig: { generatedAt: '2026-04-13T10:00:00Z' } } };
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce(makeCompletedResult(2, 'Before', '2026-04-13T10:00:00Z'));

    const { result } = renderHook(() => useWhiteboardStoryFlow());
    await waitFor(() => expect(result.current.whiteboardStory.concept?.title).toBe('Before'));

    // Simulate ExportStudio dispatching the event after a rename
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce(makeCompletedResult(2, 'After Rename', '2026-04-13T10:00:00Z'));
    act(() => {
      window.dispatchEvent(new CustomEvent('section-title-renamed', { detail: { bookId: BOOK_ID } }));
    });

    await waitFor(() => expect(result.current.whiteboardStory.concept?.title).toBe('After Rename'));
    expect(mockLoadWhiteboardStoryBook).toHaveBeenCalledTimes(2);
  });

  it('ignores section-title-renamed event for a different book', async () => {
    sessionRef.current = { linkedBookId: BOOK_ID };
    bookDataRef.current = { book: { whiteboardStoryConfig: { generatedAt: '2026-04-13T10:00:00Z' } } };
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce(makeCompletedResult(2, 'Before', '2026-04-13T10:00:00Z'));

    const { result } = renderHook(() => useWhiteboardStoryFlow());
    await waitFor(() => expect(result.current.whiteboardStory.concept?.title).toBe('Before'));

    act(() => {
      window.dispatchEvent(new CustomEvent('section-title-renamed', { detail: { bookId: 'other-book-id' } }));
    });

    await new Promise((r) => setTimeout(r, 20));
    // Should NOT have called load a second time
    expect(mockLoadWhiteboardStoryBook).toHaveBeenCalledTimes(1);
  });

  it('updateLocalSection() performs optimistic content update', async () => {
    sessionRef.current = { linkedBookId: BOOK_ID };
    bookDataRef.current = { book: { whiteboardStoryConfig: { generatedAt: '2026-04-13T10:00:00Z' } } };
    mockLoadWhiteboardStoryBook.mockResolvedValueOnce(makeCompletedResult(2, 'Title', '2026-04-13T10:00:00Z'));

    const { result } = renderHook(() => useWhiteboardStoryFlow());
    await waitFor(() => expect(result.current.whiteboardStory.status).toBe('complete'));

    act(() => result.current.updateLocalSection(0, 'hello world updated content'));

    expect(result.current.whiteboardStory.generatedSections?.[0]).toMatchObject({
      content: 'hello world updated content',
      wordCount: 4,
    });
    // second section untouched
    expect(result.current.whiteboardStory.generatedSections?.[1]?.content).toBe('content-1');
  });
});
