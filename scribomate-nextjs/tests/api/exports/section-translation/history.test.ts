/**
 * Translation History API Route Tests
 * GET /api/exports/section-translation/history/[bookId]
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMockSupabaseClient } from '../../../mocks/supabase';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => Promise.resolve({
    auth: {
      getUser: vi.fn(() => Promise.resolve({ data: { user: null }, error: null })),
    },
    from: vi.fn(() => ({})),
  })),
}));

import { createClient } from '@/lib/supabase/server';
import { GET } from '@/app/api/exports/section-translation/history/[bookId]/route';
import { NextRequest } from 'next/server';

describe('GET /api/exports/section-translation/history/[bookId]', () => {
  const bookId = '123e4567-e89b-12d3-a456-426614174001';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const createRequest = (locale?: string) => {
    const url = locale
      ? `http://localhost/api/exports/section-translation/history/${bookId}?locale=${locale}`
      : `http://localhost/api/exports/section-translation/history/${bookId}`;
    return new NextRequest(url, { method: 'GET' });
  };

  const createParams = () => Promise.resolve({ bookId });

  it('should return 401 when not authenticated', async () => {
    const response = await GET(createRequest('en'), { params: createParams() });
    expect(response.status).toBe(401);
  });

  it('should return 400 when locale is missing', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'test-user' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET(createRequest(), { params: createParams() });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toContain('locale');
  });

  it('should return sections with translation status', async () => {
    const mockSections = [
      {
        id: 'section-1',
        name: 'Der dunkle Wald',
        section_order: 0,
        translations: {
          en: {
            name: 'The Dark Forest',
            content: 'Once upon a time...',
            translatedAt: '2026-02-11T12:00:00.000Z',
            ttsAudio: null,
          },
        },
      },
      {
        id: 'section-2',
        name: 'Die Reise',
        section_order: 1,
        translations: {},
      },
    ];

    const mockClient = createMockSupabaseClient({
      user: { id: 'test-user' },
      tables: {
        cnt_books: { data: { book_data: { book: { language: 'de' } } }, error: null },
        cnt_book_sections: { data: mockSections, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET(createRequest('en'), { params: createParams() });
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.sections).toHaveLength(2);
    expect(data.data.sections[0].hasTranslation).toBe(true);
    expect(data.data.sections[0].translatedName).toBe('The Dark Forest');
    expect(data.data.sections[1].hasTranslation).toBe(false);
    expect(data.data.summary.totalSections).toBe(2);
    expect(data.data.summary.translatedSections).toBe(1);
    expect(data.data.bookLanguage).toBe('de');
  });

  it('should return empty statuses when no sections exist', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: 'test-user' },
      tables: {
        cnt_books: { data: { book_data: { book: { language: 'de' } } }, error: null },
        cnt_book_sections: { data: [], error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET(createRequest('en'), { params: createParams() });
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.data.sections).toHaveLength(0);
    expect(data.data.summary.totalSections).toBe(0);
    expect(data.data.summary.translatedSections).toBe(0);
  });
});
