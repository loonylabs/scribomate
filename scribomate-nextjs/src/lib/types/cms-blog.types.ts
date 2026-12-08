/**
 * CMS Blog Types
 *
 * TypeScript interfaces for the public blog (cms_blog_posts).
 * Multilingual via locale + translation_group_id pattern.
 *
 * @since Blog CMS Foundation
 */

import type { JSONContent } from '@tiptap/core';
import {
  isValidBlogCategory,
  type BlogCategorySlug,
} from '@/lib/config/blog-categories.config';

// =============================================================================
// Blog Post
// =============================================================================

export type BlogLocale = 'de' | 'en';

export interface CmsBlogPost {
  id: string;
  translationGroupId: string;
  locale: BlogLocale;
  slug: string;
  category: BlogCategorySlug;
  title: string;
  excerpt: string | null;
  content: JSONContent;
  tags: string[];
  readingTimeMinutes: number | null;
  seoTitle: string | null;
  seoDescription: string | null;
  seoKeywords: string[] | null;
  isPublished: boolean;
  showCta: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Slim variant for listing pages (excerpt + cover, no content body).
 */
export type CmsBlogPostListItem = Omit<CmsBlogPost, 'content'>;

// =============================================================================
// DB Row Type (snake_case)
// =============================================================================

export interface CmsBlogPostRow {
  id: string;
  translation_group_id: string;
  locale: string;
  slug: string;
  category: string;
  title: string;
  excerpt: string | null;
  content: Record<string, unknown>;
  tags: string[];
  reading_time_minutes: number | null;
  seo_title: string | null;
  seo_description: string | null;
  seo_keywords: string[] | null;
  is_published: boolean;
  show_cta: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

// =============================================================================
// Input Types
// =============================================================================

export interface CreateBlogPostInput {
  translationGroupId?: string;
  locale: BlogLocale;
  slug: string;
  category: BlogCategorySlug;
  title: string;
  excerpt?: string;
  content: JSONContent;
  tags?: string[];
  readingTimeMinutes?: number;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string[];
  isPublished?: boolean;
  showCta?: boolean;
}

export interface UpdateBlogPostInput {
  slug?: string;
  category?: BlogCategorySlug;
  title?: string;
  excerpt?: string | null;
  content?: JSONContent;
  tags?: string[];
  readingTimeMinutes?: number | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  seoKeywords?: string[] | null;
  isPublished?: boolean;
  showCta?: boolean;
  publishedAt?: string | null;
}

// =============================================================================
// Mapping
// =============================================================================

function isBlogLocale(value: string): value is BlogLocale {
  return value === 'de' || value === 'en';
}

export function mapBlogPostRowToBlogPost(row: CmsBlogPostRow): CmsBlogPost {
  if (!isBlogLocale(row.locale)) {
    throw new Error(`Unsupported blog locale: ${row.locale}`);
  }
  if (!isValidBlogCategory(row.category)) {
    throw new Error(`Unsupported blog category: ${row.category}`);
  }
  return {
    id: row.id,
    translationGroupId: row.translation_group_id,
    locale: row.locale,
    slug: row.slug,
    category: row.category,
    title: row.title,
    excerpt: row.excerpt,
    content: row.content as JSONContent,
    tags: row.tags ?? [],
    readingTimeMinutes: row.reading_time_minutes,
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
    seoKeywords: row.seo_keywords,
    isPublished: row.is_published,
    showCta: row.show_cta,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapBlogPostRowToListItem(row: CmsBlogPostRow): CmsBlogPostListItem {
  const full = mapBlogPostRowToBlogPost(row);
  const { content: _content, ...rest } = full;
  return rest;
}
