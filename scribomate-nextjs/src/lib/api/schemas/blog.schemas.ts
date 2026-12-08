/**
 * Blog Zod Validation Schemas
 *
 * Validates Tiptap JSON content + post metadata for admin routes.
 *
 * @since Blog CMS
 */

import { z } from 'zod';
import {
  BLOG_CATEGORY_SLUGS,
  type BlogCategorySlug,
} from '@/lib/config/blog-categories.config';

const slugRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Built from the TS config, so adding a new category in the config file
// automatically updates the schema. Keep DB CHECK constraint in sync.
// Cast preserves the narrow literal-union type so route handlers receive
// `BlogCategorySlug` (not `string`) from `parsed.data.category`.
const categorySchema = z.enum(
  BLOG_CATEGORY_SLUGS as [BlogCategorySlug, ...BlogCategorySlug[]],
);

// Tiptap JSON content. We accept any object shape — Tiptap's renderer is
// the source of truth, defensive parsing happens via try/catch in the
// renderer component.
const tiptapContentSchema = z
  .object({})
  .passthrough()
  .refine((v) => v && typeof v === 'object' && (v as Record<string, unknown>).type === 'doc', {
    message: 'Tiptap content must be a doc node',
  });

const localeSchema = z.enum(['de', 'en']);

const slugSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens');

const tagsSchema = z
  .array(z.string().min(1).max(50).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Tag must be lowercase alphanumeric with hyphens'))
  .max(10);

export const createBlogPostSchema = z
  .object({
    translationGroupId: z.string().uuid().optional(),
    locale: localeSchema,
    slug: slugSchema,
    category: categorySchema,
    title: z.string().min(1).max(500),
    excerpt: z.string().max(500).optional(),
    content: tiptapContentSchema,
    tags: tagsSchema.optional(),
    seoTitle: z.string().max(255).optional(),
    seoDescription: z.string().max(500).optional(),
    seoKeywords: z.array(z.string().max(50)).max(20).optional(),
    isPublished: z.boolean().optional(),
    showCta: z.boolean().optional(),
  })
  .strict();

export type CreateBlogPostBody = z.infer<typeof createBlogPostSchema>;

export const updateBlogPostSchema = z
  .object({
    slug: slugSchema.optional(),
    category: categorySchema.optional(),
    title: z.string().min(1).max(500).optional(),
    excerpt: z.string().max(500).nullable().optional(),
    content: tiptapContentSchema.optional(),
    tags: tagsSchema.optional(),
    seoTitle: z.string().max(255).nullable().optional(),
    seoDescription: z.string().max(500).nullable().optional(),
    seoKeywords: z.array(z.string().max(50)).max(20).nullable().optional(),
    isPublished: z.boolean().optional(),
    showCta: z.boolean().optional(),
  })
  .strict();

export type UpdateBlogPostBody = z.infer<typeof updateBlogPostSchema>;

export const publicBlogQuerySchema = z
  .object({
    locale: localeSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
