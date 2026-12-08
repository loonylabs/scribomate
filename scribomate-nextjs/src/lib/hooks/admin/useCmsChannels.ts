/**
 * Hook for managing CMS channels in the admin UI.
 *
 * @since Story cms02: CMS Admin UI
 */

import { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { cmsService } from '@/lib/services/cms.service';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import type { CmsChannel, UpdateChannelInput } from '@/lib/types/cms.types';

export function useCmsChannels() {
  const { t } = useTranslation();
  const toast = useToast();
  const [channels, setChannels] = useState<CmsChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadChannels = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await cmsService.fetchChannels();
      setChannels(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load channels';
      logger.error('Failed to load channels', { context: 'useCmsChannels', error: msg });
      setError(msg);
      toast.error(t('admin.cms.loadError', 'Failed to load channels'));
    } finally {
      setLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  const updateChannel = useCallback(
    async (id: string, data: UpdateChannelInput) => {
      try {
        const updated = await cmsService.updateChannel(id, data);
        setChannels((prev) =>
          prev.map((ch) => (ch.id === id ? updated : ch))
        );
        toast.success(t('admin.cms.channelUpdated', 'Channel updated'));
        return updated;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update channel';
        logger.error('Failed to update channel', { context: 'useCmsChannels', error: msg });
        toast.error(t('admin.cms.updateError', 'Failed to update channel'));
        throw err;
      }
    },
    [t, toast]
  );

  return { channels, loading, error, loadChannels, updateChannel };
}
