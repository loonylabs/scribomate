/**
 * CMS Types
 *
 * TypeScript interfaces for the unified CMS system:
 * - Channels (content groupings like Kids, Teens, Classics)
 * - Channel Books (book assignments with locale-specific metadata)
 *
 * @since Story cms01: CMS Foundation
 */

// =============================================================================
// Platform Links
// =============================================================================

export interface ChannelPlatformLinks {
  youtube_de?: string;
  youtube_en?: string;
  spotify_de?: string;
  spotify_en?: string;
}

export interface BookPlatformLinks {
  youtube?: string;
  spotify?: string;
}

// =============================================================================
// Channel
// =============================================================================

export interface CmsChannel {
  id: string;
  name: string;
  emoji: string;
  accentColor: string;
  titleKey: string;
  descriptionKey: string;
  platformLinks: ChannelPlatformLinks;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// =============================================================================
// Channel Book
// =============================================================================

export interface CmsChannelBook {
  id: string;
  channelId: string;
  bookId: string;
  locale: string;
  slug: string | null;
  seoDescription: string | null;
  seoKeywords: string[] | null;
  platformLinks: BookPlatformLinks;
  isFeatured: boolean;
  publicPdfUrl: string | null;
  publicAudioUrl: string | null;
  publicCoverUrl: string | null;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Enriched type for admin list (includes book title etc.)
 */
export interface CmsChannelBookWithDetails extends CmsChannelBook {
  bookTitle: string;
  bookLanguage: string;
  sectionCount: number;
  hasAudio: boolean;
}

/**
 * Featured book with channel info for landing page display.
 * Extends CmsChannelBookWithDetails with channel name/emoji for URL building and display.
 */
export interface CmsChannelBookFeatured extends CmsChannelBookWithDetails {
  channelName: string;
  channelEmoji: string;
}

// =============================================================================
// DB Row Types (snake_case from Supabase)
// =============================================================================

export interface CmsChannelRow {
  id: string;
  name: string;
  emoji: string;
  accent_color: string;
  title_key: string;
  description_key: string;
  platform_links: Record<string, unknown>;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CmsChannelBookRow {
  id: string;
  channel_id: string;
  book_id: string;
  locale: string;
  slug: string | null;
  seo_description: string | null;
  seo_keywords: string[] | null;
  platform_links: Record<string, unknown>;
  is_featured: boolean;
  public_pdf_url: string | null;
  public_audio_url: string | null;
  public_cover_url: string | null;
  display_order: number;
  created_at: string;
  updated_at: string;
}

// =============================================================================
// Input Types
// =============================================================================

export interface CreateChannelBookInput {
  channelId: string;
  bookId: string;
  locale: string;
  slug?: string;
  seoDescription?: string;
  platformLinks?: BookPlatformLinks;
  isFeatured?: boolean;
  displayOrder?: number;
}

export interface UpdateChannelInput {
  emoji?: string;
  accentColor?: string;
  platformLinks?: ChannelPlatformLinks;
  isActive?: boolean;
  displayOrder?: number;
}

export interface UpdateChannelBookInput {
  slug?: string;
  seoDescription?: string;
  seoKeywords?: string[];
  platformLinks?: BookPlatformLinks;
  isFeatured?: boolean;
  publicPdfUrl?: string | null;
  publicAudioUrl?: string | null;
  publicCoverUrl?: string | null;
  displayOrder?: number;
}

// =============================================================================
// Mapping Helpers
// =============================================================================

export function mapChannelRowToChannel(row: CmsChannelRow): CmsChannel {
  return {
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    accentColor: row.accent_color,
    titleKey: row.title_key,
    descriptionKey: row.description_key,
    platformLinks: row.platform_links as ChannelPlatformLinks,
    displayOrder: row.display_order,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapChannelBookRowToChannelBook(row: CmsChannelBookRow): CmsChannelBook {
  return {
    id: row.id,
    channelId: row.channel_id,
    bookId: row.book_id,
    locale: row.locale,
    slug: row.slug,
    seoDescription: row.seo_description,
    seoKeywords: row.seo_keywords,
    platformLinks: row.platform_links as BookPlatformLinks,
    isFeatured: row.is_featured,
    publicPdfUrl: row.public_pdf_url,
    publicAudioUrl: row.public_audio_url,
    publicCoverUrl: row.public_cover_url,
    displayOrder: row.display_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
