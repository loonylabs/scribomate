/**
 * Zod schemas for the Keyword Intelligence API routes.
 *
 * Rule: new fields flowing through API routes MUST
 * be declared here first. Zod's default `.strip()` silently drops
 * unknown fields, which has bitten this codebase before.
 */

import { z } from 'zod';

export const contentTypeLensSchema = z.enum(['video', 'audio', 'book']);

export const keywordSuggestSchema = z.object({
  query: z.string().trim().min(2).max(100),
  language: z.enum(['de', 'en']),
  /**
   * Content-type lens used for opportunity score weighting.
   * Defaults to `video` which matches Scribomate's primary use case.
   */
  contentType: contentTypeLensSchema.optional().default('video'),
  limit: z.number().int().min(1).max(30).optional().default(15),
});

export type KeywordSuggestInput = z.infer<typeof keywordSuggestSchema>;

/**
 * Schema for the `GET /api/seo/keywords/lookup` query string.
 */
export const keywordLookupSchema = z.object({
  q: z.string().trim().min(2).max(100),
  language: z.enum(['de', 'en']),
  contentType: contentTypeLensSchema.optional().default('video'),
});

export type KeywordLookupInput = z.infer<typeof keywordLookupSchema>;

/**
 * User-picked focus keywords persisted in `book_data.book.seoKeywords`.
 *
 * Flat list of 0-5 keywords — all equal weight. Used both for
 * client-side form validation (PlotFormDialog) and server-side
 * enrichment in the Export Studio SEO pipeline (kwi05).
 */
export const seoKeywordSelectionSchema = z.object({
  keywords: z.array(z.string().trim().min(2).max(100)).max(5),
  contentType: contentTypeLensSchema,
  updatedAt: z.string(),
});

export type SeoKeywordSelectionInput = z.infer<typeof seoKeywordSelectionSchema>;

/**
 * Schema for `POST /api/seo/keywords/meta` — batch metadata lookup
 * for a list of already-picked keywords.
 */
export const keywordMetaSchema = z.object({
  keywords: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
  language: z.enum(['de', 'en']),
  contentType: contentTypeLensSchema.optional().default('video'),
});

export type KeywordMetaInput = z.infer<typeof keywordMetaSchema>;
