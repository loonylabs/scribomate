// @vitest-environment jsdom
/**
 * useAITitleGeneration Hook Tests
 *
 * Tests the AI title generation hook's endpoint, quota info extraction and
 * toast display. Ensures that credit usage is properly shown to users after
 * title generation.
 *
 * @since Toast fix for quota display
 *
 * Endpoint history: this suite used to mock `API_ENDPOINTS.AI_BOOK_TITLE` to
 * the literal '/api/ai/book-title/create'. That route was deleted in fea9a7b52
 * (R42 Phase 2.2), so the hook had been answering 404 for every user while the
 * suite stayed green — the mock had frozen the broken path. The endpoint is now
 * asserted against the route that actually exists on disk.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { createMockToastContext, createMockTranslation } from '../mocks/contexts';

// Mock all dependencies
vi.mock('@/lib/services/runLLMJob', () => ({
  postViaJobPipeline: vi.fn(),
}));

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: vi.fn(),
  // Pulled in transitively once parseApiError is in the import graph
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

vi.mock('@/lib/contexts/ModelSelectionContext', () => ({
  useModelSelection: vi.fn().mockReturnValue({
    getSelectedModel: vi.fn().mockReturnValue('mock-model'),
    getTemperaturePreset: vi.fn().mockReturnValue('balanced'),
    getReasoningEffort: vi.fn().mockReturnValue('default'),
  }),
}));

// Import the hook and mocked modules
import { useAITitleGeneration } from '@/lib/hooks/useAITitleGeneration';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { useToast } from '@/lib/hooks/useToast';
import { useTranslation } from 'react-i18next';

/** Shape returned by postViaJobPipeline: payload under `data`, quota alongside. */
const jobResult = (titles: unknown[], quotaInfo?: unknown) => ({
  data: { titles },
  ...(quotaInfo ? { quotaInfo } : {}),
});

const TITLE = { name: 'Test Title', description: 'A test title', coreElements: ['test'] };

describe('useAITitleGeneration', () => {
  let mockToastContext: ReturnType<typeof createMockToastContext>;
  let mockTranslation: ReturnType<typeof createMockTranslation>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockToastContext = createMockToastContext();
    mockTranslation = createMockTranslation();

    vi.mocked(useToast).mockReturnValue(mockToastContext as any);
    vi.mocked(useTranslation).mockReturnValue(mockTranslation as never);
  });

  describe('endpoint', () => {
    it('should call the initiate route that exists, not the deleted legacy one', async () => {
      vi.mocked(postViaJobPipeline).mockResolvedValue(jobResult([TITLE]) as never);

      const { result } = renderHook(() => useAITitleGeneration());

      await act(async () => {
        await result.current.generateAITitle('book-123', { title: 'Test Book' });
      });

      expect(postViaJobPipeline).toHaveBeenCalledWith(
        '/api/ai/book-title/create/initiate',
        expect.anything(),
        expect.anything(),
      );
    });

    it('should send the bookId where extractBookId can find it', async () => {
      vi.mocked(postViaJobPipeline).mockResolvedValue(jobResult([TITLE]) as never);

      const { result } = renderHook(() => useAITitleGeneration());

      await act(async () => {
        await result.current.generateAITitle('book-123', { title: 'Test Book' });
      });

      // Nested, not top-level: bookCreatorRequestSchema declares no top-level
      // bookId, so z.object would strip one before the route ever saw it.
      // Without this the job lands in sys_jobs_llm with book_id null and the
      // per-book cost analysis loses the row.
      const body = vi.mocked(postViaJobPipeline).mock.calls[0][1] as {
        scribomateBookData?: { bookId?: string };
      };
      expect(body.scribomateBookData?.bookId).toBe('book-123');
    });
  });

  describe('quotaInfo extraction and toast display', () => {
    it('should show success toast with the quota info the job reports', async () => {
      const mockQuotaInfo = {
        creditsUsed: 5,
        creditsRemaining: 95,
        costDollars: 0.001,
      };

      vi.mocked(postViaJobPipeline).mockResolvedValue(
        jobResult([TITLE], mockQuotaInfo) as never,
      );

      const { result } = renderHook(() => useAITitleGeneration());

      await act(async () => {
        await result.current.generateAITitle('book-123', { title: 'Test Book' });
      });

      await waitFor(() => {
        expect(mockToastContext.successWithQuota).toHaveBeenCalledWith(
          expect.any(String),
          mockQuotaInfo,
        );
      });
    });

    it('should not show toast when quotaInfo is missing', async () => {
      vi.mocked(postViaJobPipeline).mockResolvedValue(jobResult([TITLE]) as never);

      const { result } = renderHook(() => useAITitleGeneration());

      await act(async () => {
        await result.current.generateAITitle('book-123', { title: 'Test Book' });
      });

      await waitFor(() => {
        expect(result.current.aiSuggestion).not.toBeNull();
      });

      expect(mockToastContext.successWithQuota).not.toHaveBeenCalled();
    });

    it('should set aiSuggestion from response titles', async () => {
      const mockTitles = [
        { name: 'Title 1', description: 'Desc 1', coreElements: ['elem1'] },
        { name: 'Title 2', description: 'Desc 2', coreElements: ['elem2'] },
      ];

      vi.mocked(postViaJobPipeline).mockResolvedValue(
        jobResult(mockTitles, { creditsUsed: 1, creditsRemaining: 99 }) as never,
      );

      const { result } = renderHook(() => useAITitleGeneration());

      await act(async () => {
        await result.current.generateAITitle('book-123', { title: 'Test Book' });
      });

      await waitFor(() => {
        expect(result.current.aiSuggestion).toEqual(mockTitles);
      });
    });

    it('should show error toast on API failure', async () => {
      vi.mocked(postViaJobPipeline).mockRejectedValue(new Error('API Error'));

      const { result } = renderHook(() => useAITitleGeneration());

      await act(async () => {
        await result.current.generateAITitle('book-123', { title: 'Test Book' });
      });

      await waitFor(() => {
        expect(mockToastContext.error).toHaveBeenCalled();
      });

      expect(result.current.aiSuggestion).toBeNull();
    });

    it('should let an insufficient-credits error through instead of swallowing it', async () => {
      // The central credit toast lives outside this hook and only fires if the
      // typed error keeps propagating — a blanket catch would replace it with a
      // generic "Title generation failed".
      const { InsufficientCreditsError } = await import('@/lib/api/parseApiError');
      const creditError = new InsufficientCreditsError(10, 500);
      vi.mocked(postViaJobPipeline).mockRejectedValue(creditError);

      const { result } = renderHook(() => useAITitleGeneration());

      await expect(
        act(async () => {
          await result.current.generateAITitle('book-123', { title: 'Test Book' });
        }),
      ).rejects.toThrow(creditError);

      expect(mockToastContext.error).not.toHaveBeenCalled();
    });
  });

  describe('loading state', () => {
    it('should set isGeneratingTitle to true during generation', async () => {
      let resolvePromise: (value: any) => void;
      const pendingPromise = new Promise((resolve) => {
        resolvePromise = resolve;
      });

      vi.mocked(postViaJobPipeline).mockReturnValue(pendingPromise as never);

      const { result } = renderHook(() => useAITitleGeneration());

      expect(result.current.isGeneratingTitle).toBe(false);

      act(() => {
        result.current.generateAITitle('book-123', { title: 'Test Book' });
      });

      await waitFor(() => {
        expect(result.current.isGeneratingTitle).toBe(true);
      });

      await act(async () => {
        resolvePromise!(jobResult([TITLE]));
      });

      await waitFor(() => {
        expect(result.current.isGeneratingTitle).toBe(false);
      });
    });
  });

  describe('clearSuggestion', () => {
    it('should clear aiSuggestion when called', async () => {
      vi.mocked(postViaJobPipeline).mockResolvedValue(jobResult([TITLE]) as never);

      const { result } = renderHook(() => useAITitleGeneration());

      await act(async () => {
        await result.current.generateAITitle('book-123', { title: 'Test Book' });
      });

      await waitFor(() => {
        expect(result.current.aiSuggestion).not.toBeNull();
      });

      act(() => {
        result.current.clearSuggestion();
      });

      expect(result.current.aiSuggestion).toBeNull();
    });
  });
});
