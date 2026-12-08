/**
 * CMS Channel Repository Tests
 *
 * @since Story cms01: CMS Foundation
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { CmsChannelRepository } from '@/repositories/cms-channel.repository';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

// --- Test helpers ---

function createChainableMock(finalResult: { data: any; error: any }) {
  const chainable: any = {};
  const methods = ['select', 'eq', 'neq', 'order', 'limit', 'single', 'update', 'insert', 'delete'];
  methods.forEach((method) => {
    chainable[method] = vi.fn().mockReturnValue(chainable);
  });
  chainable.then = (resolve: (value: any) => any, reject?: (reason: any) => any) =>
    Promise.resolve(finalResult).then(resolve, reject);
  return chainable;
}

const CHANNEL_ROW_KIDS = {
  id: 'ch-1',
  name: 'kids',
  emoji: '🧸',
  accent_color: 'text-red-400',
  title_key: 'channels.lines.kids.title',
  description_key: 'channels.lines.kids.description',
  platform_links: { youtube_de: 'https://youtube.com/kids-de' },
  display_order: 1,
  is_active: true,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
};

const CHANNEL_ROW_TEENS = {
  id: 'ch-2',
  name: 'teens',
  emoji: '🎧',
  accent_color: 'text-purple-400',
  title_key: 'channels.lines.teens.title',
  description_key: 'channels.lines.teens.description',
  platform_links: {},
  display_order: 2,
  is_active: false,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
};

function createMockClient(options: {
  channels?: any[];
  channelsError?: { message: string; code?: string };
  updateResult?: any;
  updateError?: { message: string };
}) {
  const mockFrom = vi.fn().mockReturnValue(
    createChainableMock({
      data: options.channels ?? [],
      error: options.channelsError ?? null,
    })
  );

  return { from: mockFrom } as unknown as RepositoryClient;
}

describe('CmsChannelRepository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('loadAll', () => {
    test('returns all channels ordered by display_order', async () => {
      const client = createMockClient({ channels: [CHANNEL_ROW_KIDS, CHANNEL_ROW_TEENS] });
      const repo = new CmsChannelRepository(client);

      const channels = await repo.loadAll();

      expect(channels).toHaveLength(2);
      expect(channels[0].name).toBe('kids');
      expect(channels[0].accentColor).toBe('text-red-400');
      expect(channels[0].isActive).toBe(true);
      expect(channels[1].name).toBe('teens');
      expect(channels[1].isActive).toBe(false);
    });

    test('returns empty array when no channels exist', async () => {
      const client = createMockClient({ channels: [] });
      const repo = new CmsChannelRepository(client);

      const channels = await repo.loadAll();
      expect(channels).toEqual([]);
    });

    test('throws on database error', async () => {
      const client = createMockClient({ channelsError: { message: 'DB error' } });
      const repo = new CmsChannelRepository(client);

      await expect(repo.loadAll()).rejects.toThrow('Failed to load channels');
    });
  });

  describe('loadActive', () => {
    test('returns only is_active=true channels', async () => {
      const client = createMockClient({ channels: [CHANNEL_ROW_KIDS] });
      const repo = new CmsChannelRepository(client);

      const channels = await repo.loadActive();

      expect(channels).toHaveLength(1);
      expect(channels[0].name).toBe('kids');
      expect(channels[0].isActive).toBe(true);
    });
  });

  describe('loadByName', () => {
    test('returns channel when found', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: CHANNEL_ROW_KIDS, error: null })
      );
      const client = { from: mockFrom } as unknown as RepositoryClient;
      const repo = new CmsChannelRepository(client);

      const channel = await repo.loadByName('kids');

      expect(channel).not.toBeNull();
      expect(channel!.name).toBe('kids');
      expect(channel!.emoji).toBe('🧸');
    });

    test('returns null for unknown channel', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: null, error: { code: 'PGRST116', message: 'Not found' } })
      );
      const client = { from: mockFrom } as unknown as RepositoryClient;
      const repo = new CmsChannelRepository(client);

      const channel = await repo.loadByName('nonexistent');
      expect(channel).toBeNull();
    });
  });

  describe('update', () => {
    test('updates and returns channel with camelCase mapping', async () => {
      const updatedRow = { ...CHANNEL_ROW_KIDS, platform_links: { youtube_de: 'https://new-url.com' } };
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: updatedRow, error: null })
      );
      const client = { from: mockFrom } as unknown as RepositoryClient;
      const repo = new CmsChannelRepository(client);

      const channel = await repo.update('ch-1', {
        platformLinks: { youtube_de: 'https://new-url.com' },
      });

      expect(channel.platformLinks.youtube_de).toBe('https://new-url.com');
    });

    test('throws on database error', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: null, error: { message: 'Update failed' } })
      );
      const client = { from: mockFrom } as unknown as RepositoryClient;
      const repo = new CmsChannelRepository(client);

      await expect(repo.update('ch-1', { isActive: false })).rejects.toThrow('Failed to update channel');
    });
  });
});
