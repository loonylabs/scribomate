/**
 * Zod schemas for SEO metadata generation endpoints
 */
import { z } from 'zod';
import { uuidSchema, nonEmptyString } from './common.schema';

/**
 * Schema for generating book SEO metadata
 *
 * When episodeId is provided, the book's SEO will include the series context
 * with YouTube Hybrid title suffix: "| SeriesName #EpisodeNumber"
 */
export const generateBookSeoSchema = z.object({
  bookId: uuidSchema,
  model: nonEmptyString,
  /**
   * Optional episode ID to include series context for YouTube Hybrid title.
   * When provided, the generated SEO title will include the series suffix.
   */
  episodeId: uuidSchema.optional(),
  /** Optional channel name for brand SEO (appears in tags + description) */
  channelName: z.string().max(100).optional(),
  /**
   * Optional footer text appended verbatim to the end of the generated description.
   * Used for static backlinks (e.g., "Created with Scribomate — https://scribomate.ai").
   * The prompt reserves budget for this so it does not eat into the SEO-relevant description.
   */
  footerText: z.string().max(500).optional(),
});

export type GenerateBookSeoInput = z.infer<typeof generateBookSeoSchema>;

/**
 * Schema for generating episode SEO metadata
 */
export const generateEpisodeSeoSchema = z.object({
  episodeId: uuidSchema,
  model: nonEmptyString,
});

export type GenerateEpisodeSeoInput = z.infer<typeof generateEpisodeSeoSchema>;

/**
 * Flat YouTube-style SEO metadata schema. Used both as the `youtube` bucket
 * inside book SEO and for series/episode (legacy flat) endpoints.
 */
export const youtubeSeoMetadataSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(5000),
  shortDescription: z.string().max(160).optional(),
  tags: z.array(z.string()).max(30),
  videoFilename: z.string().min(1).max(200),
  generatedAt: z.string(),
});

/**
 * Social-platform overlay metadata schema (TikTok + Instagram).
 *
 * Mirrors `SocialOverlayMetadata` from `series.types.ts`. The hashtag
 * cap is 5 — Instagram's hard limit since December 2025; TikTok 2026
 * algorithm guidance also caps at 3-5 for best discovery.
 */
export const socialOverlayMetadataSchema = z.object({
  overlayHook: z.string().min(1).max(80),
  overlayCta: z.string().min(1).max(60),
  caption: z.string().min(1).max(150),
  hashtags: z.array(z.string()).max(5).optional(),
  generatedAt: z.string(),
});

/**
 * Note: there is no dedicated PATCH/PUT endpoint for book SEO. Saves go
 * through the generic `PATCH /api/books/[bookId]` route with a permissive
 * sub-field schema. If a strict server-side validator becomes desirable,
 * compose `youtubeSeoMetadataSchema` + `socialOverlayMetadataSchema` here.
 *
 * Per-platform Generate routes write directly to the matching bucket via
 * the `set_book_seo_bucket` RPC (see migration 20260505110000) — these
 * never accept a full BookSeoMetadata payload from clients.
 */

/**
 * Schema for triggering TikTok SEO generation for a book.
 */
export const generateBookSeoTiktokSchema = z.object({
  bookId: uuidSchema,
  model: nonEmptyString,
  /** Optional channel name shown in caption framing (not in overlay). */
  channelName: z.string().max(100).optional(),
  /**
   * Optional fully-qualified app/brand URL used in `overlayCta` (the on-video
   * CTA). Defaults to "scribomate.ai" if not provided.
   */
  appUrl: z.string().max(120).optional(),
});

export type GenerateBookSeoTiktokInput = z.infer<typeof generateBookSeoTiktokSchema>;

/**
 * Schema for triggering Instagram-Reel SEO generation for a book.
 *
 * Note: no `appUrl` — Instagram convention is "link in bio" instead of a
 * domain rendered on the video.
 */
export const generateBookSeoInstagramSchema = z.object({
  bookId: uuidSchema,
  model: nonEmptyString,
  channelName: z.string().max(100).optional(),
});

export type GenerateBookSeoInstagramInput = z.infer<typeof generateBookSeoInstagramSchema>;

/**
 * Schema for updating SEO metadata (episode level)
 * @deprecated Episode SEO should be stored in the linked book. Save via the generic PATCH /api/books/[bookId] route on the linked book instead.
 */
export const updateEpisodeSeoSchema = z.object({
  episodeId: uuidSchema,
  seo: z.object({
    title: z.string().min(1).max(100),
    description: z.string().min(1).max(5000),
    tags: z.array(z.string()).max(30),
    videoFilename: z.string().min(1).max(200),
    generatedAt: z.string(),
  }),
});

export type UpdateEpisodeSeoInput = z.infer<typeof updateEpisodeSeoSchema>;

/**
 * Schema for generating series SEO metadata (playlist level)
 */
export const generateSeriesSeoSchema = z.object({
  seriesId: uuidSchema,
  model: nonEmptyString,
});

export type GenerateSeriesSeoInput = z.infer<typeof generateSeriesSeoSchema>;

/**
 * Schema for updating SEO metadata (series level)
 */
export const updateSeriesSeoSchema = z.object({
  seriesId: uuidSchema,
  seo: z.object({
    title: z.string().min(1).max(100),
    description: z.string().min(1).max(5000),
    tags: z.array(z.string()).max(30),
    videoFilename: z.string().min(1).max(200),
    generatedAt: z.string(),
  }),
});

export type UpdateSeriesSeoInput = z.infer<typeof updateSeriesSeoSchema>;
