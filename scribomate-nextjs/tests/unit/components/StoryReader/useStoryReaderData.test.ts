// @vitest-environment jsdom
/**
 * useStoryReaderData tests — mocked Supabase + mocked resume hook.
 *
 * Covers: pipeline-running short-circuit (resume), book+sections load,
 * empty sections result, error path, reload, and bookId=null guard.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const resumeState = vi.hoisted(() => ({
  resumedPipelineId: null as string | null,
  hasResolved: true,
}));

vi.mock('@/lib/hooks/mira/useMiraPipelineResume', () => ({
  useMiraPipelineResume: () => resumeState,
}));

const bookSingleMock = vi.fn();
const sectionsOrderMock = vi.fn();
const channelMock = vi.hoisted(() => ({
  on: vi.fn().mockReturnThis(),
  subscribe: vi.fn().mockReturnThis(),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: (table: string) => {
      if (table === 'cnt_books') {
        return {
          select: () => ({
            eq: () => ({
              single: bookSingleMock,
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            order: sectionsOrderMock,
          }),
        }),
      };
    },
    channel: () => channelMock,
    removeChannel: vi.fn(),
  }),
}));

import { useStoryReaderData } from '@/components/shared/StoryReader/useStoryReaderData';

describe('useStoryReaderData', () => {
  beforeEach(() => {
    bookSingleMock.mockReset();
    sectionsOrderMock.mockReset();
    resumeState.resumedPipelineId = null;
    resumeState.hasResolved = true;
  });

  it('returns error when bookId is null', async () => {
    const { result } = renderHook(() => useStoryReaderData(null));
    await waitFor(() => expect(result.current.state.phase).toBe('error'));
  });

  it('short-circuits to pipeline-running when resume reports a running pipeline', async () => {
    resumeState.resumedPipelineId = 'pipe-abc';
    const { result } = renderHook(() => useStoryReaderData('book-1'));
    await waitFor(() =>
      expect(result.current.state.phase).toBe('pipeline-running'),
    );
    expect(result.current.state).toMatchObject({
      phase: 'pipeline-running',
      pipelineId: 'pipe-abc',
    });
    expect(bookSingleMock).not.toHaveBeenCalled();
  });

  it('loads book + sections and builds a ready viewModel', async () => {
    bookSingleMock.mockResolvedValue({
      data: {
        id: 'book-2',
        title: 'A Cosy Tale',
        book_data: {
          book: {
            sparkSeed: { derivedPitch: 'A child finds a key.', mode: 'classic' },
          },
        },
      },
      error: null,
    });
    sectionsOrderMock.mockResolvedValue({
      data: [
        {
          id: 'sec-1',
          section_order: 0,
          name: 'Opening',
          selected_draft: { content: 'Once upon a time.' },
          rewrite: null,
        },
        {
          id: 'sec-2',
          section_order: 1,
          name: 'End',
          selected_draft: { content: 'draft' },
          rewrite: { content: 'rewritten end.' },
        },
      ],
      error: null,
    });

    const { result } = renderHook(() => useStoryReaderData('book-2'));
    await waitFor(() => expect(result.current.state.phase).toBe('ready'));

    if (result.current.state.phase !== 'ready') throw new Error('phase');
    const vm = result.current.state.viewModel;

    expect(vm.bookId).toBe('book-2');
    expect(vm.title).toBe('A Cosy Tale');
    // `derivedPitch` is the raw generation prompt, not a display pitch — it is
    // intentionally NOT surfaced on the ViewModel (only `mode` is read).
    expect(vm.pitch).toBeUndefined();
    expect(vm.mode).toBe('classic');
    expect(vm.sections).toHaveLength(2);
    expect(vm.sections[0]!.content).toBe('Once upon a time.');
    expect(vm.sections[1]!.content).toBe('rewritten end.'); // rewrite preferred
    expect(result.current.state.bookMeta).toMatchObject({
      sparkSeed: { derivedPitch: 'A child finds a key.', mode: 'classic' },
    });
  });

  it('builds an empty-sections viewModel when no sections exist (yet)', async () => {
    bookSingleMock.mockResolvedValue({
      data: { id: 'book-3', title: 'T', book_data: null },
      error: null,
    });
    sectionsOrderMock.mockResolvedValue({ data: [], error: null });

    const { result } = renderHook(() => useStoryReaderData('book-3'));
    await waitFor(() => expect(result.current.state.phase).toBe('ready'));
    if (result.current.state.phase !== 'ready') throw new Error('phase');
    expect(result.current.state.viewModel.sections).toEqual([]);
  });

  it('surfaces errors from the book fetch', async () => {
    bookSingleMock.mockResolvedValue({
      data: null,
      error: { message: 'rls-denied' },
    });
    sectionsOrderMock.mockResolvedValue({ data: [], error: null });

    const { result } = renderHook(() => useStoryReaderData('book-4'));
    await waitFor(() => expect(result.current.state.phase).toBe('error'));
  });

  it('reload() re-runs the data fetch', async () => {
    bookSingleMock.mockResolvedValue({
      data: { id: 'book-5', title: 'T', book_data: null },
      error: null,
    });
    sectionsOrderMock.mockResolvedValue({ data: [], error: null });

    const { result } = renderHook(() => useStoryReaderData('book-5'));
    await waitFor(() => expect(result.current.state.phase).toBe('ready'));

    bookSingleMock.mockClear();
    sectionsOrderMock.mockClear();

    act(() => result.current.reload());
    await waitFor(() => expect(bookSingleMock).toHaveBeenCalled());
    expect(sectionsOrderMock).toHaveBeenCalled();
  });
});
