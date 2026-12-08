// @vitest-environment jsdom
/**
 * useIllustrationExport Hook Unit Tests
 *
 * Tests the illustration export hook behavior.
 *
 * @see Story TTI03: Protagonist Flow
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// Mock fetch
global.fetch = vi.fn();

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback: string) => fallback || key,
    i18n: { language: 'en' },
  }),
}));

// Mock logger
vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock useToast hook
vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => ({
    toast: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }),
}));

// Mock useInsufficientCreditsToast (uses next/navigation useRouter)
vi.mock('@/lib/hooks/useInsufficientCreditsToast', () => ({
  useInsufficientCreditsToast: () => () => false,
}));

// Mock api.client
vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
  },
}));

// Mock postViaJobPipeline (kept for resume-job path)
vi.mock('@/lib/services/runLLMJob', () => ({
  postViaJobPipeline: vi.fn(),
}));

// Mock runCharacterExtractionPipeline — extractCharacters now goes through the two-phase pipeline
vi.mock('@/lib/services/runCharacterExtractionPipeline', () => ({
  runCharacterExtractionPipeline: vi.fn(),
}));

// Mock ScribomateBookStorageContext — the hook now reads book_data, seriesId,
// syncedBookId from this context instead of issuing its own GET /api/books/[id].
const mockStorageContext = {
  data: {} as Record<string, unknown>,
  syncedBookId: null as string | null,
  syncFromServer: vi.fn(async () => {}),
  seriesId: null as string | null,
  creationMode: null as 'whiteboard' | 'book-creator' | 'mira' | null,
};
vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: () => mockStorageContext,
}));

// Mock TTI quota
vi.mock('@/lib/tti/ttiQuota', () => ({
  getEstimatedTTICredits: vi.fn(() => 4000),
}));

// Mock illustration providers
const mockProvider = {
  mode: 'mira-cards' as const,
  bookLanguage: 'de' as const,
  getStoryContext: vi.fn(() => ({
    title: 'The Magic Forest',
    premise: 'A story about a brave rabbit.',
    mainCharacter: { name: 'Luna', description: 'A small white rabbit' },
  })),
  hasExistingCharacters: vi.fn(() => false),
  getExistingCharacters: vi.fn(async () => []),
  needsCharacterExtraction: vi.fn(() => true),
  getCharacterExtractionMode: vi.fn(() => 'protagonist-plus' as const),
  getSectionsForExtraction: vi.fn((sections: any[]) => sections.slice(0, 3)),
  getMaxSectionsForExtraction: vi.fn(() => 3),
  buildPremise: vi.fn(() => 'A story about a brave rabbit.'),
  getPersonalization: vi.fn(() => ({ childName: 'Emma', childAge: 5 })),
  transformToIllustrationCharacters: vi.fn(() => []),
  sectionHasContent: vi.fn((section: any) => !!section.selectedDraft?.content || !!section.content),
  getSectionContent: vi.fn((section: any) => section.content || section.selectedDraft?.content || ''),
};

vi.mock('@/lib/illustration/providers', () => ({
  createIllustrationDataProvider: vi.fn(() => mockProvider),
  canCreateProvider: vi.fn(() => true),
}));

import { useIllustrationExport } from '@/lib/hooks/illustration/useIllustrationExport';
import { apiClient } from '@/lib/services/api.client';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { runCharacterExtractionPipeline } from '@/lib/services/runCharacterExtractionPipeline';

describe('useIllustrationExport', () => {
  const mockBookData = {
    book: {
      id: 'book-123',
      book_data: {
        concept: {
          title: 'The Magic Forest',
          premise: 'A story about a brave rabbit.',
          mainCharacter: {
            name: 'Luna',
            description: 'A small white rabbit',
          },
        },
        sections: [
          { chapterIndex: 0, title: 'Chapter 1', content: 'Once upon a time...' },
        ],
        personalization: {
          childName: 'Emma',
          childAge: 5,
        },
      },
    },
  };

  // Updated to match R40 unified character extraction response (slim overlay).
  // The route upserts canonical details into cnt_entities and returns only the
  // rendering overlay to the frontend.
  const mockCharactersResponse = {
    data: {
      characters: [
        {
          id: 'char-luna',
          entityId: 'entity-luna',
          source: 'mira-cards' as const,
          defaultRender: {
            visualDescription: 'A small white rabbit with fluffy ears and bright blue eyes.',
          },
        },
      ],
    },
  };

  // For backward compatibility tests
  const mockSectionsResponse = {
    sections: [
      { id: 'section-1', name: 'Chapter 1', selectedDraft: { content: 'Once upon a time...' } },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    (global.fetch as any).mockClear();
    // Reset context state and pre-populate with the synced book so the hook
    // can derive bookData immediately (mirrors useBookFromUrl having run).
    mockStorageContext.data = mockBookData.book.book_data;
    mockStorageContext.syncedBookId = 'book-123';
    mockStorageContext.seriesId = null;
    mockStorageContext.creationMode = null;
  });

  it('should initialize with loading state', async () => {
    // Simulate context not yet synced for this book
    mockStorageContext.syncedBookId = null;

    const { result } = renderHook(() =>
      useIllustrationExport({ bookId: 'book-123' })
    );

    // Initial state should be loading
    expect(result.current.isLoadingBook).toBe(true);
  });

  it('should load book data on mount', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(mockSectionsResponse);

    const { result } = renderHook(() =>
      useIllustrationExport({ bookId: 'book-123' })
    );

    await waitFor(() => {
      expect(result.current.isLoadingBook).toBe(false);
    });

    // Hook no longer fetches /api/books/[id] — book_data comes from the
    // ScribomateBookStorageContext. Only sections endpoint is called here.
    expect(apiClient.get).toHaveBeenCalledWith('/api/books/book-123/sections');
    expect(apiClient.get).not.toHaveBeenCalledWith('/api/books/book-123');
    expect(result.current.bookData).toBeDefined();
  });

  it('should extract protagonist description after startIllustrationFlow', async () => {
    // Mock sections call only — book_data comes from context now
    vi.mocked(apiClient.get).mockResolvedValueOnce(mockSectionsResponse);
    // extractCharacters now routes through the two-phase runCharacterExtractionPipeline.
    // Returns { extractedCharacters, creditsUsed } directly (no envelope).
    vi.mocked(runCharacterExtractionPipeline).mockResolvedValueOnce({
      extractedCharacters: mockCharactersResponse.data.characters,
      creditsUsed: 1000,
    });
    vi.mocked(apiClient.patch).mockResolvedValue({ success: true });

    const { result } = renderHook(() =>
      useIllustrationExport({ bookId: 'book-123' })
    );

    // Wait for book to load
    await waitFor(() => {
      expect(result.current.isLoadingBook).toBe(false);
    });

    // Should not be started yet
    expect(result.current.isStarted).toBe(false);

    // Start the flow
    await act(async () => {
      await result.current.startIllustrationFlow();
    });

    // Now should be started with protagonist character
    await waitFor(() => {
      expect(result.current.isStarted).toBe(true);
      expect(result.current.protagonistCharacter).not.toBeNull();
    });

    // Verify the character overlay was extracted (R40: slim overlay; canonical name lives on entity)
    expect(result.current.protagonistCharacter?.id).toBeDefined();
    expect(result.current.protagonistCharacter?.defaultRender?.visualDescription).toBe(
      'A small white rabbit with fluffy ears and bright blue eyes.'
    );
  });

  it('should return estimated credits', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(mockSectionsResponse);

    const { result } = renderHook(() =>
      useIllustrationExport({ bookId: 'book-123' })
    );

    await waitFor(() => {
      expect(result.current.isLoadingBook).toBe(false);
    });

    expect(result.current.estimatedCredits).toBe(4000);
  });

  it('should use existing illustration data if available', async () => {
    // Updated to use unified characters[] format. book_data comes from
    // context; populate the context before rendering the hook.
    const bookDataWithIllustration = {
      ...mockBookData.book.book_data,
      illustration: {
        characters: [
          {
            id: 'char-luna',
            entityId: 'entity-luna',
            source: 'mira-cards',
            defaultRender: {
              visualDescription: 'A cute rabbit',
              image: {
                imageUrl: 'https://example.com/image.png',
                storagePath: 'user/book/characters/char-luna.png',
                prompt: 'A cute white rabbit',
                generatedAt: '2024-01-01T00:00:00Z',
              },
            },
          },
        ],
      },
    };
    mockStorageContext.data = bookDataWithIllustration;

    vi.mocked(apiClient.get).mockResolvedValueOnce(mockSectionsResponse);
    // No POST calls should happen since we have existing data

    const { result } = renderHook(() =>
      useIllustrationExport({ bookId: 'book-123' })
    );

    await waitFor(() => {
      expect(result.current.isLoadingBook).toBe(false);
    });

    // Should use existing character with image (R40: image lives on defaultRender)
    expect(result.current.protagonistCharacter).toBeDefined();
    expect(result.current.protagonistCharacter?.defaultRender?.image?.imageUrl).toBe(
      'https://example.com/image.png'
    );
  });
});
