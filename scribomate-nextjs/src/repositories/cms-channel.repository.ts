/**
 * CMS Channel Repository
 *
 * Handles persistence of channels in the cms_channels table.
 * Channels are top-level content groupings (e.g., Kids, Teens, Classics).
 *
 * @since Story cms01: CMS Foundation
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type {
  CmsChannel,
  CmsChannelRow,
  UpdateChannelInput,
  ChannelPlatformLinks,
} from '@/lib/types/cms.types';
import { mapChannelRowToChannel } from '@/lib/types/cms.types';

const COLUMNS = 'id, name, emoji, accent_color, title_key, description_key, platform_links, display_order, is_active, created_at, updated_at';

export class CmsChannelRepository {
  constructor(private readonly client?: RepositoryClient) {}

  async loadAll(): Promise<CmsChannel[]> {
    logger.debug('Loading all channels', { context: 'CmsChannelRepository.loadAll' });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_channels')
      .select(COLUMNS)
      .order('display_order');

    if (error) {
      logger.error('Failed to load channels', {
        context: 'CmsChannelRepository.loadAll',
        error: error.message,
      });
      throw new Error(`Failed to load channels: ${error.message}`);
    }

    const channels = ((data || []) as CmsChannelRow[]).map(mapChannelRowToChannel);
    logger.info('Loaded channels', {
      context: 'CmsChannelRepository.loadAll',
      metadata: { count: channels.length },
    });
    return channels;
  }

  async loadActive(): Promise<CmsChannel[]> {
    logger.debug('Loading active channels', { context: 'CmsChannelRepository.loadActive' });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_channels')
      .select(COLUMNS)
      .eq('is_active', true)
      .order('display_order');

    if (error) {
      logger.error('Failed to load active channels', {
        context: 'CmsChannelRepository.loadActive',
        error: error.message,
      });
      throw new Error(`Failed to load active channels: ${error.message}`);
    }

    const channels = ((data || []) as CmsChannelRow[]).map(mapChannelRowToChannel);
    logger.info('Loaded active channels', {
      context: 'CmsChannelRepository.loadActive',
      metadata: { count: channels.length },
    });
    return channels;
  }

  async loadByName(name: string): Promise<CmsChannel | null> {
    logger.debug('Loading channel by name', {
      context: 'CmsChannelRepository.loadByName',
      metadata: { name },
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_channels')
      .select(COLUMNS)
      .eq('name', name)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null;
      }
      logger.error('Failed to load channel by name', {
        context: 'CmsChannelRepository.loadByName',
        error: error.message,
        metadata: { name },
      });
      throw new Error(`Failed to load channel: ${error.message}`);
    }

    return data ? mapChannelRowToChannel(data as CmsChannelRow) : null;
  }

  async loadById(id: string): Promise<CmsChannel | null> {
    logger.debug('Loading channel by id', {
      context: 'CmsChannelRepository.loadById',
      metadata: { id },
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_channels')
      .select(COLUMNS)
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null;
      }
      logger.error('Failed to load channel by id', {
        context: 'CmsChannelRepository.loadById',
        error: error.message,
        metadata: { id },
      });
      throw new Error(`Failed to load channel: ${error.message}`);
    }

    return data ? mapChannelRowToChannel(data as CmsChannelRow) : null;
  }

  async update(id: string, input: UpdateChannelInput): Promise<CmsChannel> {
    logger.debug('Updating channel', {
      context: 'CmsChannelRepository.update',
      metadata: { id, fields: Object.keys(input) },
    });

    const supabase = await resolveClient(this.client);

    const updateData: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.emoji !== undefined) updateData.emoji = input.emoji;
    if (input.accentColor !== undefined) updateData.accent_color = input.accentColor;
    if (input.platformLinks !== undefined) updateData.platform_links = input.platformLinks;
    if (input.isActive !== undefined) updateData.is_active = input.isActive;
    if (input.displayOrder !== undefined) updateData.display_order = input.displayOrder;

    const { data, error } = await supabase
      .from('cms_channels')
      .update(updateData)
      .eq('id', id)
      .select(COLUMNS)
      .single();

    if (error) {
      logger.error('Failed to update channel', {
        context: 'CmsChannelRepository.update',
        error: error.message,
        metadata: { id },
      });
      throw new Error(`Failed to update channel: ${error.message}`);
    }

    const channel = mapChannelRowToChannel(data as CmsChannelRow);
    logger.info('Channel updated', {
      context: 'CmsChannelRepository.update',
      metadata: { id: channel.id, name: channel.name },
    });
    return channel;
  }
}

export function createCmsChannelRepository(client?: RepositoryClient): CmsChannelRepository {
  return new CmsChannelRepository(client);
}
