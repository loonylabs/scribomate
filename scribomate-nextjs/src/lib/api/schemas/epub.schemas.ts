/**
 * EPUB Zod Schemas
 *
 * Validation schemas for EPUB page layout API routes.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { z } from 'zod';

export const epubPageTemplateSchema = z.enum([
  'image-top',
  'image-bottom',
  'image-left',
  'fullscreen-overlay',
  'text-only',
]);

export const focalPointSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
});

export const epubPageSchema = z.object({
  id: z.string(),
  pageNumber: z.number().int().min(1),
  template: epubPageTemplateSchema,
  text: z.string(),
  title: z.string().optional(),
  imageUrl: z.string().optional(),
  imageStoragePath: z.string().optional(),
  momentId: z.string().optional(),
  sectionId: z.string(),
  imageAspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
  imageSplitPercent: z.number().min(30).max(70).optional(),
  focalPoint: focalPointSchema.optional(),
  imageZoom: z.number().min(100).max(300).optional(),
});

export const epubCoverConceptSchema = z.object({
  prompt: z.string(),
  colorPalette: z.array(z.string()),
  mood: z.string(),
  composition: z.string(),
  titlePlacement: z.string(),
  generatedAt: z.string(),
});

// ─── Flow Editor Schemas ──────────────────────────────────

export const epubPageBreakSchema = z.object({
  id: z.string(),
  paragraphIndex: z.number().int().min(0),
  sentenceIndex: z.number().int().min(0).optional(),
});

export const epubPageConfigSchema = z.object({
  template: epubPageTemplateSchema,
  momentId: z.string().optional(),
  imageUrl: z.string().optional(),
  imageStoragePath: z.string().optional(),
  imageAspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
  imageSplitPercent: z.number().min(30).max(70).optional(),
  focalPoint: focalPointSchema.optional(),
  imageZoom: z.number().min(100).max(300).optional(),
});

export const flowEditorSectionStateSchema = z.object({
  sectionId: z.string(),
  pageBreaks: z.array(epubPageBreakSchema),
  pageConfigs: z.record(z.string(), epubPageConfigSchema),
  contentHash: z.string().optional(),
});

export const flowEditorStateSchema = z.object({
  sections: z.record(z.string(), flowEditorSectionStateSchema),
  activeSectionId: z.string().optional(),
  version: z.number().int(),
});

// ─── Book Layout Schema ───────────────────────────────────

export const epubBookLayoutSchema = z.object({
  pages: z.array(epubPageSchema),
  coverImageUrl: z.string().optional(),
  coverImageStoragePath: z.string().optional(),
  coverConcept: epubCoverConceptSchema.optional(),
  updatedAt: z.string(),
  autoSplitVersion: z.number().int(),
  flowEditorState: flowEditorStateSchema.optional(),
});

export type EpubPageSchemaType = z.infer<typeof epubPageSchema>;
export type EpubBookLayoutSchemaType = z.infer<typeof epubBookLayoutSchema>;
export type FlowEditorStateSchemaType = z.infer<typeof flowEditorStateSchema>;
