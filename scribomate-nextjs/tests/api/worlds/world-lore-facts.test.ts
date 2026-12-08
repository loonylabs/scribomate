/**
 * World Lore Facts API Tests
 * POST /api/worlds/[worldId]/lore/facts
 *
 * @since WorldLore Feature
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the server Supabase client
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => Promise.resolve({
    auth: {
      getUser: vi.fn(() => Promise.resolve({ data: { user: null }, error: null })),
    },
    from: vi.fn(() => ({})),
  })),
}));

// Mock the WorldLoreRepository
vi.mock('@/repositories/world-lore.repository', () => ({
  createWorldLoreRepository: vi.fn(() => ({
    mergeFacts: vi.fn(),
  })),
}));

import { createClient } from '@/lib/supabase/server';
import { createWorldLoreRepository } from '@/repositories/world-lore.repository';
import { POST } from '@/app/api/worlds/[worldId]/lore/facts/route';
import { NextRequest } from 'next/server';
import type { LoreFact } from '@/types/world-lore.types';

describe('POST /api/worlds/[worldId]/lore/facts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockFacts: LoreFact[] = [
    {
      id: 'fact-1',
      fact: 'The protagonist has a sister named Elena',
      category: 'relationship',
      source: { episodeNumber: 1, sectionTitle: 'Chapter 1' },
    },
    {
      id: 'fact-2',
      fact: 'The village festival happens every spring',
      category: 'event',
      source: { episodeNumber: 1, sectionTitle: 'Chapter 2' },
    },
  ];

  it('returns 401 when not authenticated', async () => {
    const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore/facts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ facts: mockFacts }),
    });

    const response = await POST(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.success).toBe(false);
  });

  it('merges facts when authenticated with valid data', async () => {
    const mockSupabase = {
      auth: {
        getUser: vi.fn(() => Promise.resolve({
          data: { user: { id: 'test-user-id' } },
          error: null,
        })),
      },
      from: vi.fn(() => ({})),
    };

    vi.mocked(createClient).mockResolvedValueOnce(mockSupabase as any);

    const mockRepo = {
      mergeFacts: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(createWorldLoreRepository).mockReturnValue(mockRepo as any);

    const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore/facts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ facts: mockFacts }),
    });

    const response = await POST(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.mergedCount).toBe(2);
    expect(mockRepo.mergeFacts).toHaveBeenCalledWith('test-world-id', 'test-user-id', mockFacts);
  });

  it('returns validation error for empty facts array', async () => {
    const mockSupabase = {
      auth: {
        getUser: vi.fn(() => Promise.resolve({
          data: { user: { id: 'test-user-id' } },
          error: null,
        })),
      },
      from: vi.fn(() => ({})),
    };

    vi.mocked(createClient).mockResolvedValueOnce(mockSupabase as any);

    const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore/facts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ facts: [] }),
    });

    const response = await POST(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.success).toBe(false);
  });

  it('returns validation error for missing facts field', async () => {
    const mockSupabase = {
      auth: {
        getUser: vi.fn(() => Promise.resolve({
          data: { user: { id: 'test-user-id' } },
          error: null,
        })),
      },
      from: vi.fn(() => ({})),
    };

    vi.mocked(createClient).mockResolvedValueOnce(mockSupabase as any);

    const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore/facts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    const response = await POST(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.success).toBe(false);
  });
});
