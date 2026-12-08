/**
 * CMS Channel Book Repository
 *
 * Handles persistence of book-to-channel assignments in the cms_channel_books table.
 * Each entry represents a book visible in a channel with locale-specific metadata.
 *
 * @since Story cms01: CMS Foundation
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import type { Database } from '@/lib/supabase/database.types';
import { logger } from '@/lib/logging';
import { extractBookMetadata } from '@/lib/utils/bookMetadata';
import type {
  CmsChannelBook,
  CmsChannelBookRow,
  CmsChannelBookWithDetails,
  CmsChannelBookFeatured,
  CreateChannelBookInput,
  UpdateChannelBookInput as UpdateInput,
  BookPlatformLinks,
} from '@/lib/types/cms.types';
import { mapChannelBookRowToChannelBook } from '@/lib/types/cms.types';

const COLUMNS = 'id, channel_id, book_id, locale, slug, seo_description, seo_keywords, platform_links, is_featured, public_pdf_url, public_audio_url, public_cover_url, display_order, created_at, updated_at';

const COLUMNS_WITH_BOOK = `
  id, channel_id, book_id, locale, slug, seo_description, seo_keywords, platform_links, is_featured, public_pdf_url, public_audio_url, public_cover_url, display_order, created_at, updated_at,
  book:cnt_books!inner(id, title, book_data, cnt_book_sections(id))
`;

const COLUMNS_WITH_BOOK_AND_CHANNEL = `
  id, channel_id, book_id, locale, slug, seo_description, seo_keywords, platform_links, is_featured, public_pdf_url, public_audio_url, public_cover_url, display_order, created_at, updated_at,
  book:cnt_books!inner(id, title, book_data, cnt_book_sections(id)),
  channel:cms_channels!inner(name, emoji)
`;

interface BookJoinRow extends CmsChannelBookRow {
  book: {
    id: string;
    title: string;
    book_data: Record<string, unknown> | null;
    cnt_book_sections: { id: string }[];
  };
}

interface BookChannelJoinRow extends BookJoinRow {
  channel: {
    name: string;
    emoji: string;
  };
}

function mapToWithDetails(row: BookJoinRow, hasAudio: boolean): CmsChannelBookWithDetails {
  const base = mapChannelBookRowToChannelBook(row);
  const metadata = extractBookMetadata(row.book.book_data);

  return {
    ...base,
    bookTitle: row.book.title,
    bookLanguage: metadata.language || 'en',
    sectionCount: row.book.cnt_book_sections?.length || 0,
    hasAudio,
  };
}

export class CmsChannelBookRepository {
  constructor(private readonly client?: RepositoryClient) {}

  async loadByChannel(channelId: string, locale?: string): Promise<CmsChannelBookWithDetails[]> {
    logger.debug('Loading books by channel', {
      context: 'CmsChannelBookRepository.loadByChannel',
      metadata: { channelId, locale },
    });

    const supabase = await resolveClient(this.client);
    let query = supabase
      .from('cms_channel_books')
      .select(COLUMNS_WITH_BOOK)
      .eq('channel_id', channelId)
      .order('display_order');

    if (locale) {
      query = query.eq('locale', locale);
    }

    const { data, error } = await query;

    if (error) {
      logger.error('Failed to load channel books', {
        context: 'CmsChannelBookRepository.loadByChannel',
        error: error.message,
        metadata: { channelId },
      });
      throw new Error(`Failed to load channel books: ${error.message}`);
    }

    const rows = (data || []) as BookJoinRow[];
    const audioSet = await this.getAudioAvailability(supabase, rows.map(r => r.book_id));
    const books = rows.map(row => mapToWithDetails(row, audioSet.has(row.book_id)));

    logger.info('Loaded channel books', {
      context: 'CmsChannelBookRepository.loadByChannel',
      metadata: { channelId, count: books.length },
    });
    return books;
  }

  async loadBySlug(slug: string): Promise<CmsChannelBookWithDetails | null> {
    logger.debug('Loading channel book by slug', {
      context: 'CmsChannelBookRepository.loadBySlug',
      metadata: { slug },
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_channel_books')
      .select(COLUMNS_WITH_BOOK)
      .eq('slug', slug)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null;
      }
      logger.error('Failed to load channel book by slug', {
        context: 'CmsChannelBookRepository.loadBySlug',
        error: error.message,
        metadata: { slug },
      });
      throw new Error(`Failed to load channel book: ${error.message}`);
    }

    if (!data) return null;

    const row = data as BookJoinRow;
    const audioSet = await this.getAudioAvailability(supabase, [row.book_id]);
    return mapToWithDetails(row, audioSet.has(row.book_id));
  }

  async loadByBookId(bookId: string): Promise<CmsChannelBook[]> {
    logger.debug('Loading channel books by book id', {
      context: 'CmsChannelBookRepository.loadByBookId',
      metadata: { bookId },
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_channel_books')
      .select(COLUMNS)
      .eq('book_id', bookId)
      .order('created_at');

    if (error) {
      logger.error('Failed to load channel books by book id', {
        context: 'CmsChannelBookRepository.loadByBookId',
        error: error.message,
        metadata: { bookId },
      });
      throw new Error(`Failed to load channel books: ${error.message}`);
    }

    return ((data || []) as CmsChannelBookRow[]).map(mapChannelBookRowToChannelBook);
  }

  async loadFeatured(): Promise<CmsChannelBookWithDetails[]> {
    logger.debug('Loading featured books', {
      context: 'CmsChannelBookRepository.loadFeatured',
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_channel_books')
      .select(COLUMNS_WITH_BOOK)
      .eq('is_featured', true)
      .order('display_order');

    if (error) {
      logger.error('Failed to load featured books', {
        context: 'CmsChannelBookRepository.loadFeatured',
        error: error.message,
      });
      throw new Error(`Failed to load featured books: ${error.message}`);
    }

    const rows = (data || []) as BookJoinRow[];
    const audioSet = await this.getAudioAvailability(supabase, rows.map(r => r.book_id));
    const books = rows.map(row => mapToWithDetails(row, audioSet.has(row.book_id)));

    logger.info('Loaded featured books', {
      context: 'CmsChannelBookRepository.loadFeatured',
      metadata: { count: books.length },
    });
    return books;
  }

  async loadFeaturedWithChannel(): Promise<CmsChannelBookFeatured[]> {
    logger.debug('Loading featured books with channel info', {
      context: 'CmsChannelBookRepository.loadFeaturedWithChannel',
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_channel_books')
      .select(COLUMNS_WITH_BOOK_AND_CHANNEL)
      .eq('is_featured', true)
      .order('display_order');

    if (error) {
      logger.error('Failed to load featured books with channel', {
        context: 'CmsChannelBookRepository.loadFeaturedWithChannel',
        error: error.message,
      });
      throw new Error(`Failed to load featured books: ${error.message}`);
    }

    const rows = (data || []) as BookChannelJoinRow[];
    const audioSet = await this.getAudioAvailability(supabase, rows.map(r => r.book_id));

    const books = rows.map(row => ({
      ...mapToWithDetails(row, audioSet.has(row.book_id)),
      channelName: row.channel.name,
      channelEmoji: row.channel.emoji,
    }));

    logger.info('Loaded featured books with channel', {
      context: 'CmsChannelBookRepository.loadFeaturedWithChannel',
      metadata: { count: books.length },
    });
    return books;
  }

  async create(input: CreateChannelBookInput): Promise<CmsChannelBook> {
    logger.debug('Creating channel book', {
      context: 'CmsChannelBookRepository.create',
      metadata: { channelId: input.channelId, bookId: input.bookId, locale: input.locale },
    });

    const supabase = await resolveClient(this.client);

    const insertData = {
      channel_id: input.channelId,
      book_id: input.bookId,
      locale: input.locale,
      ...(input.slug !== undefined && { slug: input.slug }),
      ...(input.seoDescription !== undefined && { seo_description: input.seoDescription }),
      ...(input.platformLinks !== undefined && { platform_links: input.platformLinks as unknown }),
      ...(input.isFeatured !== undefined && { is_featured: input.isFeatured }),
      ...(input.displayOrder !== undefined && { display_order: input.displayOrder }),
    } as Database['public']['Tables']['cms_channel_books']['Insert'];

    const { data, error } = await supabase
      .from('cms_channel_books')
      .insert(insertData)
      .select(COLUMNS)
      .single();

    if (error) {
      logger.error('Failed to create channel book', {
        context: 'CmsChannelBookRepository.create',
        error: error.message,
        metadata: { channelId: input.channelId, bookId: input.bookId },
      });
      throw new Error(`Failed to create channel book: ${error.message}`);
    }

    const channelBook = mapChannelBookRowToChannelBook(data as CmsChannelBookRow);
    logger.info('Channel book created', {
      context: 'CmsChannelBookRepository.create',
      metadata: { id: channelBook.id, channelId: channelBook.channelId, bookId: channelBook.bookId },
    });
    return channelBook;
  }

  async update(id: string, input: UpdateInput): Promise<CmsChannelBook> {
    logger.debug('Updating channel book', {
      context: 'CmsChannelBookRepository.update',
      metadata: { id, fields: Object.keys(input) },
    });

    const supabase = await resolveClient(this.client);

    const updateData: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.slug !== undefined) updateData.slug = input.slug;
    if (input.seoDescription !== undefined) updateData.seo_description = input.seoDescription;
    if (input.seoKeywords !== undefined) updateData.seo_keywords = input.seoKeywords;
    if (input.platformLinks !== undefined) updateData.platform_links = input.platformLinks;
    if (input.isFeatured !== undefined) updateData.is_featured = input.isFeatured;
    if (input.publicPdfUrl !== undefined) updateData.public_pdf_url = input.publicPdfUrl;
    if (input.publicAudioUrl !== undefined) updateData.public_audio_url = input.publicAudioUrl;
    if (input.publicCoverUrl !== undefined) updateData.public_cover_url = input.publicCoverUrl;
    if (input.displayOrder !== undefined) updateData.display_order = input.displayOrder;

    const { data, error } = await supabase
      .from('cms_channel_books')
      .update(updateData)
      .eq('id', id)
      .select(COLUMNS)
      .single();

    if (error) {
      logger.error('Failed to update channel book', {
        context: 'CmsChannelBookRepository.update',
        error: error.message,
        metadata: { id },
      });
      throw new Error(`Failed to update channel book: ${error.message}`);
    }

    const channelBook = mapChannelBookRowToChannelBook(data as CmsChannelBookRow);
    logger.info('Channel book updated', {
      context: 'CmsChannelBookRepository.update',
      metadata: { id: channelBook.id },
    });
    return channelBook;
  }

  async delete(id: string): Promise<void> {
    logger.debug('Deleting channel book', {
      context: 'CmsChannelBookRepository.delete',
      metadata: { id },
    });

    const supabase = await resolveClient(this.client);
    const { error } = await supabase
      .from('cms_channel_books')
      .delete()
      .eq('id', id);

    if (error) {
      logger.error('Failed to delete channel book', {
        context: 'CmsChannelBookRepository.delete',
        error: error.message,
        metadata: { id },
      });
      throw new Error(`Failed to delete channel book: ${error.message}`);
    }

    logger.info('Channel book deleted', {
      context: 'CmsChannelBookRepository.delete',
      metadata: { id },
    });
  }

  async isSlugTaken(slug: string, excludeId?: string): Promise<boolean> {
    const supabase = await resolveClient(this.client);
    let query = supabase
      .from('cms_channel_books')
      .select('id')
      .eq('slug', slug);

    if (excludeId) {
      query = query.neq('id', excludeId);
    }

    const { data } = await query.limit(1);
    return (data?.length || 0) > 0;
  }

  private async getAudioAvailability(
    supabase: RepositoryClient,
    bookIds: string[]
  ): Promise<Set<string>> {
    if (bookIds.length === 0) return new Set();

    const { data: audioJobs } = await supabase
      .from('sys_jobs_export')
      .select('book_id')
      .in('book_id', bookIds)
      .eq('export_type', 'section-audio')
      .eq('status', 'COMPLETED');

    return new Set((audioJobs || []).filter((j) => j.book_id != null).map((j) => j.book_id!));
  }
}

export function createCmsChannelBookRepository(client?: RepositoryClient): CmsChannelBookRepository {
  return new CmsChannelBookRepository(client);
}
