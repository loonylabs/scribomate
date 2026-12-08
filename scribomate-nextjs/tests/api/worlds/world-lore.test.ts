/**
 * World Lore API Tests
 * GET/PUT /api/worlds/[worldId]/lore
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

// Mock the WorldRepository
vi.mock('@/repositories/world.repository', () => ({
  createWorldRepository: vi.fn(() => ({
    loadWorldLore: vi.fn(),
    saveWorldLore: vi.fn(),
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { createWorldRepository } from '@/repositories/world.repository';
import { GET, PUT } from '@/app/api/worlds/[worldId]/lore/route';
import { NextRequest } from 'next/server';

describe('/api/worlds/[worldId]/lore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockWorldLore = {
    premise: 'A world where magic is powered by emotions',
    rules: [
      { id: 'rule-1', rule: 'Magic drains energy', category: 'magic', immutable: true },
    ],
    places: [
      { id: 'place-1', name: 'Crystal City', description: 'A city made of crystal' },
    ],
    namingConventions: { characters: 'Nordic-inspired' },
    facts: [],
  };

  describe('GET /api/worlds/[worldId]/lore', () => {
    it('returns 401 when not authenticated', async () => {
      const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore', {
        method: 'GET',
      });

      const response = await GET(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.success).toBe(false);
    });

    it('returns WorldLore when authenticated', async () => {
      const mockSupabase = {
        auth: {
          getUser: vi.fn(() => Promise.resolve({
            data: { user: { id: 'test-user-id' } },
            error: null,
          })),
        },
      };

      vi.mocked(createClient).mockResolvedValueOnce(mockSupabase as any);

      const mockRepo = {
        loadWorldLore: vi.fn().mockResolvedValue(mockWorldLore),
        saveWorldLore: vi.fn(),
      };
      vi.mocked(createWorldRepository).mockReturnValue(mockRepo as any);

      const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore', {
        method: 'GET',
      });

      const response = await GET(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.worldLore).toEqual(mockWorldLore);
      expect(mockRepo.loadWorldLore).toHaveBeenCalledWith('test-world-id', 'test-user-id');
    });

    it('returns null when no WorldLore exists', async () => {
      const mockSupabase = {
        auth: {
          getUser: vi.fn(() => Promise.resolve({
            data: { user: { id: 'test-user-id' } },
            error: null,
          })),
        },
      };

      vi.mocked(createClient).mockResolvedValueOnce(mockSupabase as any);

      const mockRepo = {
        loadWorldLore: vi.fn().mockResolvedValue(null),
        saveWorldLore: vi.fn(),
      };
      vi.mocked(createWorldRepository).mockReturnValue(mockRepo as any);

      const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore', {
        method: 'GET',
      });

      const response = await GET(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.worldLore).toBeNull();
    });
  });

  describe('PUT /api/worlds/[worldId]/lore', () => {
    it('returns 401 when not authenticated', async () => {
      const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ worldLore: mockWorldLore }),
      });

      const response = await PUT(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.success).toBe(false);
    });

    it('saves WorldLore when authenticated with valid data', async () => {
      const mockSupabase = {
        auth: {
          getUser: vi.fn(() => Promise.resolve({
            data: { user: { id: 'test-user-id' } },
            error: null,
          })),
        },
      };

      vi.mocked(createClient).mockResolvedValueOnce(mockSupabase as any);

      const mockRepo = {
        loadWorldLore: vi.fn(),
        saveWorldLore: vi.fn().mockResolvedValue(mockWorldLore),
      };
      vi.mocked(createWorldRepository).mockReturnValue(mockRepo as any);

      const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ worldLore: mockWorldLore }),
      });

      const response = await PUT(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.worldLore).toEqual(mockWorldLore);
      expect(mockRepo.saveWorldLore).toHaveBeenCalledWith('test-world-id', 'test-user-id', mockWorldLore);
    });

    it('returns validation error for invalid WorldLore structure', async () => {
      const mockSupabase = {
        auth: {
          getUser: vi.fn(() => Promise.resolve({
            data: { user: { id: 'test-user-id' } },
            error: null,
          })),
        },
      };

      vi.mocked(createClient).mockResolvedValueOnce(mockSupabase as any);

      const invalidWorldLore = { premise: 'test' }; // Missing required fields

      const request = new NextRequest('http://localhost/api/worlds/test-world-id/lore', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ worldLore: invalidWorldLore }),
      });

      const response = await PUT(request, { params: Promise.resolve({ worldId: 'test-world-id' }) });
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.success).toBe(false);
    });
  });
});
