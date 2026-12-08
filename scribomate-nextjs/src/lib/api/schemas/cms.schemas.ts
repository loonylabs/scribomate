/**
 * CMS Zod Validation Schemas
 *
 * Schemas for all CMS admin and public API inputs.
 *
 * @since Story cms01: CMS Foundation
 */

import { z } from 'zod';

// =============================================================================
// Platform Links
// =============================================================================

export const channelPlatformLinksSchema = z.object({
  youtube_de: z.string().url().optional(),
  youtube_en: z.string().url().optional(),
  spotify_de: z.string().url().optional(),
  spotify_en: z.string().url().optional(),
}).strict();

export const bookPlatformLinksSchema = z.object({
  youtube: z.string().url().optional(),
  spotify: z.string().url().optional(),
}).strict();

// =============================================================================
// Admin Schemas
// =============================================================================

const slugRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const updateChannelSchema = z.object({
  emoji: z.string().max(10).optional(),
  accentColor: z.string().max(50).optional(),
  platformLinks: channelPlatformLinksSchema.optional(),
  isActive: z.boolean().optional(),
  displayOrder: z.number().int().min(0).optional(),
}).strict();

export type UpdateChannelInput = z.infer<typeof updateChannelSchema>;

export const addChannelBookSchema = z.object({
  bookId: z.string().uuid(),
  locale: z.string().min(2).max(5),
  slug: z.string().max(255).regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens').optional(),
  seoDescription: z.string().max(500).optional(),
  platformLinks: bookPlatformLinksSchema.optional(),
  isFeatured: z.boolean().optional(),
  displayOrder: z.number().int().min(0).optional(),
}).strict();

export type AddChannelBookInput = z.infer<typeof addChannelBookSchema>;

export const updateChannelBookSchema = z.object({
  slug: z.string().max(255).regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens').optional(),
  seoDescription: z.string().max(500).optional(),
  seoKeywords: z.array(z.string().max(50)).max(20).optional(),
  platformLinks: bookPlatformLinksSchema.optional(),
  isFeatured: z.boolean().optional(),
  publicPdfUrl: z.string().url().nullable().optional(),
  publicAudioUrl: z.string().url().nullable().optional(),
  publicCoverUrl: z.string().url().nullable().optional(),
  displayOrder: z.number().int().min(0).optional(),
}).strict();

export type UpdateChannelBookInput = z.infer<typeof updateChannelBookSchema>;

// =============================================================================
// Public Query Schemas
// =============================================================================

export const channelBooksQuerySchema = z.object({
  locale: z.string().min(2).max(5).optional(),
}).strict();

export type ChannelBooksQuery = z.infer<typeof channelBooksQuerySchema>;
