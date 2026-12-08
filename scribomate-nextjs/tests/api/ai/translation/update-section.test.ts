/**
 * Translation Update API Route Tests
 * PATCH /api/ai/translation/update-section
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
import { PATCH } from '@/app/api/ai/translation/update-section/route';
import { NextRequest } from 'next/server';

describe('PATCH /api/ai/translation/update-section', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const validBody = {
    sectionId: '123e4567-e89b-12d3-a456-426614174000',
    bookId: '123e4567-e89b-12d3-a456-426614174001',
    targetLocale: 'en',
    translatedName: 'The Dark Forest (edited)',
    translatedContent: 'Once upon a time there was a dark forest. Edited.',
  };

  const createRequest = (body: Record<string, unknown>) => {
    return new NextRequest('http://localhost/api/ai/translation/update-section', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  };

  it('should return 401 when not authenticated', async () => {
    const response = await PATCH(createRequest(validBody));
    expect(response.status).toBe(401);
  });

  it('should return 400 with invalid schema (non-UUID sectionId)', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'test-user' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await PATCH(createRequest({
      ...validBody,
      sectionId: 'not-a-uuid',
    }));

    expect(response.status).toBe(400);
  });

  it('should return 400 when translatedContent is empty', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'test-user' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await PATCH(createRequest({
      ...validBody,
      translatedContent: '',
    }));

    expect(response.status).toBe(400);
  });

  it('should update translation and return success', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: 'test-user' },
      tables: {
        cnt_book_sections: {
          data: {
            translations: {
              en: {
                name: 'The Dark Forest',
                content: 'Once upon a time...',
                translatedAt: '2026-02-11T12:00:00.000Z',
                ttsAudio: null,
              },
            },
          },
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await PATCH(createRequest(validBody));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.translatedName).toBe('The Dark Forest (edited)');
    expect(data.data.translatedContent).toBe('Once upon a time there was a dark forest. Edited.');
    expect(data.data.targetLocale).toBe('en');
    expect(data.data.translatedAt).toBeDefined();
  });
});
