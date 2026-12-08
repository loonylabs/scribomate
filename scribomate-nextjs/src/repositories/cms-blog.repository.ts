/**
 * CMS Blog Repository
 *
 * Handles persistence of blog posts in the cms_blog_posts table.
 * Multilingual via locale + translation_group_id pattern (mirrors cms_channel_books).
 *
 * @since Blog CMS Foundation
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import type { Database } from '@/lib/supabase/database.types';
import { logger } from '@/lib/logging';
import type {
  CmsBlogPost,
  CmsBlogPostListItem,
  CmsBlogPostRow,
  CreateBlogPostInput,
  UpdateBlogPostInput,
  BlogLocale,
} from '@/lib/types/cms-blog.types';
import {
  mapBlogPostRowToBlogPost,
  mapBlogPostRowToListItem,
} from '@/lib/types/cms-blog.types';
import type { BlogCategorySlug } from '@/lib/config/blog-categories.config';

const COLUMNS = `
  id, translation_group_id, locale, slug, category, title, excerpt, content,
  tags, reading_time_minutes,
  seo_title, seo_description, seo_keywords,
  is_published, show_cta, published_at, created_at, updated_at
`;

const LIST_COLUMNS = `
  id, translation_group_id, locale, slug, category, title, excerpt,
  tags, reading_time_minutes,
  seo_title, seo_description, seo_keywords,
  is_published, show_cta, published_at, created_at, updated_at
`;

export class CmsBlogRepository {
  constructor(private readonly client?: RepositoryClient) {}

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  /**
   * Admin-only: load all posts (drafts + published) ordered newest first.
   */
  async loadAll(): Promise<CmsBlogPost[]> {
    logger.debug('Loading all blog posts', { context: 'CmsBlogRepository.loadAll' });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_blog_posts')
      .select(COLUMNS)
      .order('updated_at', { ascending: false });

    if (error) {
      logger.error('Failed to load blog posts', {
        context: 'CmsBlogRepository.loadAll',
        error: error.message,
      });
      throw new Error(`Failed to load blog posts: ${error.message}`);
    }

    return ((data || []) as CmsBlogPostRow[]).map(mapBlogPostRowToBlogPost);
  }

  /**
   * Public: load published posts for a given locale (excerpt only, no content body).
   */
  async loadPublished(locale: BlogLocale, limit?: number): Promise<CmsBlogPostListItem[]> {
    logger.debug('Loading published blog posts', {
      context: 'CmsBlogRepository.loadPublished',
      metadata: { locale, limit },
    });

    const supabase = await resolveClient(this.client);
    let query = supabase
      .from('cms_blog_posts')
      .select(LIST_COLUMNS)
      .eq('is_published', true)
      .eq('locale', locale)
      .order('published_at', { ascending: false, nullsFirst: false });

    if (limit && limit > 0) {
      query = query.limit(limit);
    }

    const { data, error } = await query;

    if (error) {
      logger.error('Failed to load published blog posts', {
        context: 'CmsBlogRepository.loadPublished',
        error: error.message,
      });
      throw new Error(`Failed to load published blog posts: ${error.message}`);
    }

    return ((data || []) as CmsBlogPostRow[]).map(mapBlogPostRowToListItem);
  }

  /**
   * Public: load a single published post by (slug, locale).
   * Returns null when not found or not published.
   */
  async loadBySlug(slug: string, locale: BlogLocale): Promise<CmsBlogPost | null> {
    logger.debug('Loading blog post by slug', {
      context: 'CmsBlogRepository.loadBySlug',
      metadata: { slug, locale },
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_blog_posts')
      .select(COLUMNS)
      .eq('slug', slug)
      .eq('locale', locale)
      .eq('is_published', true)
      .maybeSingle();

    if (error) {
      logger.error('Failed to load blog post by slug', {
        context: 'CmsBlogRepository.loadBySlug',
        error: error.message,
        metadata: { slug, locale },
      });
      throw new Error(`Failed to load blog post: ${error.message}`);
    }

    return data ? mapBlogPostRowToBlogPost(data as CmsBlogPostRow) : null;
  }

  /**
   * Public: load a post by slug, regardless of category.
   * Used by the nested route handler to detect category-mismatch and
   * issue a permanent redirect to the canonical /blog/[correct-cat]/[slug]
   * URL. Validates is_published.
   */
  async loadBySlugForRedirect(slug: string): Promise<{ slug: string; category: BlogCategorySlug; locale: BlogLocale } | null> {
    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_blog_posts')
      .select('slug, category, locale')
      .eq('slug', slug)
      .eq('is_published', true)
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to lookup slug: ${error.message}`);
    }
    if (!data) return null;
    return {
      slug: data.slug as string,
      category: data.category as BlogCategorySlug,
      locale: data.locale as BlogLocale,
    };
  }

  /**
   * Public: load posts by category for the pillar/landing page.
   */
  async loadPublishedByCategory(
    category: BlogCategorySlug,
    locale: BlogLocale,
    limit?: number,
  ): Promise<CmsBlogPostListItem[]> {
    logger.debug('Loading published blog posts by category', {
      context: 'CmsBlogRepository.loadPublishedByCategory',
      metadata: { category, locale, limit },
    });

    const supabase = await resolveClient(this.client);
    let query = supabase
      .from('cms_blog_posts')
      .select(LIST_COLUMNS)
      .eq('is_published', true)
      .eq('locale', locale)
      .eq('category', category)
      .order('published_at', { ascending: false, nullsFirst: false });

    if (limit && limit > 0) {
      query = query.limit(limit);
    }

    const { data, error } = await query;

    if (error) {
      logger.error('Failed to load published blog posts by category', {
        context: 'CmsBlogRepository.loadPublishedByCategory',
        error: error.message,
        metadata: { category, locale },
      });
      throw new Error(`Failed to load posts by category: ${error.message}`);
    }

    return ((data || []) as CmsBlogPostRow[]).map(mapBlogPostRowToListItem);
  }

  /**
   * Public: load a single published post by slug, regardless of locale.
   * Used by the public detail page where we accept either DE or EN slug
   * at the same URL path. Single-query equivalent to looping locales.
   */
  async loadBySlugAnyLocale(slug: string): Promise<CmsBlogPost | null> {
    logger.debug('Loading blog post by slug (any locale)', {
      context: 'CmsBlogRepository.loadBySlugAnyLocale',
      metadata: { slug },
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_blog_posts')
      .select(COLUMNS)
      .eq('slug', slug)
      .eq('is_published', true)
      .limit(1)
      .maybeSingle();

    if (error) {
      logger.error('Failed to load blog post by slug (any locale)', {
        context: 'CmsBlogRepository.loadBySlugAnyLocale',
        error: error.message,
        metadata: { slug },
      });
      throw new Error(`Failed to load blog post: ${error.message}`);
    }

    return data ? mapBlogPostRowToBlogPost(data as CmsBlogPostRow) : null;
  }

  /**
   * Admin: load a single post by id (regardless of publish state).
   */
  async loadById(id: string): Promise<CmsBlogPost | null> {
    logger.debug('Loading blog post by id', {
      context: 'CmsBlogRepository.loadById',
      metadata: { id },
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_blog_posts')
      .select(COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      logger.error('Failed to load blog post by id', {
        context: 'CmsBlogRepository.loadById',
        error: error.message,
        metadata: { id },
      });
      throw new Error(`Failed to load blog post: ${error.message}`);
    }

    return data ? mapBlogPostRowToBlogPost(data as CmsBlogPostRow) : null;
  }

  /**
   * Load all posts in a translation group (used for hreflang tag generation).
   * Returns published posts only (anon usage).
   */
  async loadByTranslationGroup(translationGroupId: string): Promise<CmsBlogPost[]> {
    logger.debug('Loading blog posts by translation group', {
      context: 'CmsBlogRepository.loadByTranslationGroup',
      metadata: { translationGroupId },
    });

    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_blog_posts')
      .select(COLUMNS)
      .eq('translation_group_id', translationGroupId)
      .eq('is_published', true);

    if (error) {
      logger.error('Failed to load translation group', {
        context: 'CmsBlogRepository.loadByTranslationGroup',
        error: error.message,
      });
      throw new Error(`Failed to load translation group: ${error.message}`);
    }

    return ((data || []) as CmsBlogPostRow[]).map(mapBlogPostRowToBlogPost);
  }

  /**
   * Admin: load all slugs for sitemap / generateStaticParams.
   * Returns slugs of published posts only. Includes category since the
   * post URLs are nested as /blog/[category]/[slug].
   */
  async loadPublishedSlugs(): Promise<{
    slug: string;
    locale: BlogLocale;
    category: BlogCategorySlug;
    updatedAt: string;
  }[]> {
    const supabase = await resolveClient(this.client);
    const { data, error } = await supabase
      .from('cms_blog_posts')
      .select('slug, locale, category, updated_at')
      .eq('is_published', true);

    if (error) {
      throw new Error(`Failed to load published slugs: ${error.message}`);
    }

    return (
      (data || []) as {
        slug: string;
        locale: BlogLocale;
        category: BlogCategorySlug;
        updated_at: string;
      }[]
    ).map((row) => ({
      slug: row.slug,
      locale: row.locale,
      category: row.category,
      updatedAt: row.updated_at,
    }));
  }

  // ---------------------------------------------------------------------------
  // Writes (admin-only via service role)
  // ---------------------------------------------------------------------------

  async create(input: CreateBlogPostInput): Promise<CmsBlogPost> {
    logger.debug('Creating blog post', {
      context: 'CmsBlogRepository.create',
      metadata: { slug: input.slug, locale: input.locale },
    });

    const supabase = await resolveClient(this.client);

    const insertData = {
      locale: input.locale,
      slug: input.slug,
      category: input.category,
      title: input.title,
      content: input.content as unknown as Database['public']['Tables']['cms_blog_posts']['Insert']['content'],
      tags: input.tags ?? [],
      is_published: input.isPublished ?? false,
      show_cta: input.showCta ?? true,
      ...(input.translationGroupId !== undefined && { translation_group_id: input.translationGroupId }),
      ...(input.excerpt !== undefined && { excerpt: input.excerpt }),
      ...(input.readingTimeMinutes !== undefined && { reading_time_minutes: input.readingTimeMinutes }),
      ...(input.seoTitle !== undefined && { seo_title: input.seoTitle }),
      ...(input.seoDescription !== undefined && { seo_description: input.seoDescription }),
      ...(input.seoKeywords !== undefined && { seo_keywords: input.seoKeywords }),
      // Note: published_at is stamped atomically by the INSERT trigger
      // (cms_blog_posts_stamp_published_at_insert) when is_published = true.
    } as Database['public']['Tables']['cms_blog_posts']['Insert'];

    const { data, error } = await supabase
      .from('cms_blog_posts')
      .insert(insertData)
      .select(COLUMNS)
      .single();

    if (error) {
      logger.error('Failed to create blog post', {
        context: 'CmsBlogRepository.create',
        error: error.message,
        metadata: { slug: input.slug, locale: input.locale },
      });
      throw new Error(`Failed to create blog post: ${error.message}`);
    }

    return mapBlogPostRowToBlogPost(data as CmsBlogPostRow);
  }

  async update(id: string, input: UpdateBlogPostInput): Promise<CmsBlogPost> {
    logger.debug('Updating blog post', {
      context: 'CmsBlogRepository.update',
      metadata: { id, fields: Object.keys(input) },
    });

    const supabase = await resolveClient(this.client);

    type BlogUpdate = Database['public']['Tables']['cms_blog_posts']['Update'];
    const updateData: BlogUpdate = {};
    if (input.slug !== undefined) updateData.slug = input.slug;
    if (input.category !== undefined) updateData.category = input.category;
    if (input.title !== undefined) updateData.title = input.title;
    if (input.excerpt !== undefined) updateData.excerpt = input.excerpt;
    if (input.content !== undefined) {
      updateData.content = input.content as unknown as BlogUpdate['content'];
    }
    if (input.tags !== undefined) updateData.tags = input.tags;
    if (input.readingTimeMinutes !== undefined) updateData.reading_time_minutes = input.readingTimeMinutes;
    if (input.seoTitle !== undefined) updateData.seo_title = input.seoTitle;
    if (input.seoDescription !== undefined) updateData.seo_description = input.seoDescription;
    if (input.seoKeywords !== undefined) updateData.seo_keywords = input.seoKeywords;
    if (input.isPublished !== undefined) updateData.is_published = input.isPublished;
    if (input.showCta !== undefined) updateData.show_cta = input.showCta;
    // Note: first-publish stamping of `published_at` is handled atomically by
    // the BEFORE UPDATE trigger (cms_blog_posts_stamp_published_at). The repo
    // only sets it explicitly when an admin passes a value (e.g. backdating).
    if (input.publishedAt !== undefined) updateData.published_at = input.publishedAt;

    const { data, error } = await supabase
      .from('cms_blog_posts')
      .update(updateData)
      .eq('id', id)
      .select(COLUMNS)
      .single();

    if (error) {
      logger.error('Failed to update blog post', {
        context: 'CmsBlogRepository.update',
        error: error.message,
        metadata: { id },
      });
      throw new Error(`Failed to update blog post: ${error.message}`);
    }

    return mapBlogPostRowToBlogPost(data as CmsBlogPostRow);
  }

  async delete(id: string): Promise<void> {
    logger.debug('Deleting blog post', {
      context: 'CmsBlogRepository.delete',
      metadata: { id },
    });

    const supabase = await resolveClient(this.client);
    const { error } = await supabase.from('cms_blog_posts').delete().eq('id', id);

    if (error) {
      logger.error('Failed to delete blog post', {
        context: 'CmsBlogRepository.delete',
        error: error.message,
        metadata: { id },
      });
      throw new Error(`Failed to delete blog post: ${error.message}`);
    }
  }
}

export function createCmsBlogRepository(client?: RepositoryClient): CmsBlogRepository {
  return new CmsBlogRepository(client);
}
