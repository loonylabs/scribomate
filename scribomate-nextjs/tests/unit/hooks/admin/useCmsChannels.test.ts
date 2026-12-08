// @vitest-environment jsdom
/**
 * useCmsChannels Hook Tests
 *
 * @since Story cms02: CMS Admin UI
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// Mock dependencies BEFORE importing the hook
vi.mock('@/lib/services/cms.service', () => ({
  cmsService: {
    fetchChannels: vi.fn(),
    updateChannel: vi.fn(),
  },
}));

const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
};

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => mockToast,
}));

const mockT = (key: string, fallback: string) => fallback || key;
const mockI18n = { language: 'en' };

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: mockT,
    i18n: mockI18n,
  }),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { useCmsChannels } from '@/lib/hooks/admin/useCmsChannels';
import { cmsService } from '@/lib/services/cms.service';
import type { CmsChannel } from '@/lib/types/cms.types';

const mockChannel: CmsChannel = {
  id: 'ch-1',
  name: 'kids',
  emoji: '🧸',
  accentColor: 'text-red-400',
  titleKey: 'channels.lines.kids.title',
  descriptionKey: 'channels.lines.kids.description',
  platformLinks: {},
  displayOrder: 1,
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('useCmsChannels', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('loads channels on mount', async () => {
    vi.mocked(cmsService.fetchChannels).mockResolvedValue([mockChannel]);

    const { result } = renderHook(() => useCmsChannels());

    expect(result.current.loading).toBe(true);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.channels).toEqual([mockChannel]);
    expect(result.current.error).toBeNull();
  });

  test('sets error on fetch failure', async () => {
    vi.mocked(cmsService.fetchChannels).mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() => useCmsChannels());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBe('Network error');
    expect(result.current.channels).toEqual([]);
  });

  test('updateChannel calls service with correct params', async () => {
    vi.mocked(cmsService.fetchChannels).mockResolvedValue([mockChannel]);
    const updatedChannel = { ...mockChannel, isActive: false };
    vi.mocked(cmsService.updateChannel).mockResolvedValue(updatedChannel);

    const { result } = renderHook(() => useCmsChannels());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    let returnedChannel: CmsChannel | undefined;
    await act(async () => {
      returnedChannel = await result.current.updateChannel('ch-1', { isActive: false });
    });

    expect(cmsService.updateChannel).toHaveBeenCalledWith('ch-1', { isActive: false });
    expect(returnedChannel?.isActive).toBe(false);
  });

  test('updateChannel propagates errors', async () => {
    vi.mocked(cmsService.fetchChannels).mockResolvedValue([mockChannel]);
    vi.mocked(cmsService.updateChannel).mockRejectedValue(new Error('Update failed'));

    const { result } = renderHook(() => useCmsChannels());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    let caughtError: Error | undefined;
    await act(async () => {
      try {
        await result.current.updateChannel('ch-1', { isActive: false });
      } catch (err) {
        caughtError = err as Error;
      }
    });

    expect(caughtError?.message).toBe('Update failed');
  });
});
