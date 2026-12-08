/**
 * Tests for Agent API schemas
 *
 * @since AI Agent v1.0 (Story 6: Agent UI & Monitoring)
 */

import { describe, test, expect } from 'vitest';
import {
  createAgentBookRequestSchema,
  exportStudioPipelineRequestSchema,
  timelinePipelineRequestSchema,
} from '@/lib/api/schemas/agent.schemas';

describe('createAgentBookRequestSchema', () => {
  const validRequest = {
    bookId: '550e8400-e29b-41d4-a716-446655440000',
    concept: 'A little dragon named Spark who is afraid of heights but dreams of flying',
  };

  test('accepts valid request with required fields only', () => {
    const result = createAgentBookRequestSchema.safeParse(validRequest);
    expect(result.success).toBe(true);
  });

  test('accepts valid request with all options', () => {
    const result = createAgentBookRequestSchema.safeParse({
      ...validRequest,
      options: {
        momentDensity: 'standard',
        enableAnimationVariants: false,
        enableKaraoke: true,
        videoFormat: '9:16',
        contentModel: 'gemini-2.5-flash',
        qualityModel: 'gemini-2.5-flash',
        directorModel: 'gemini-2.5-pro',
      },
    });
    expect(result.success).toBe(true);
  });

  test('rejects missing bookId', () => {
    const result = createAgentBookRequestSchema.safeParse({
      concept: validRequest.concept,
    });
    expect(result.success).toBe(false);
  });

  test('rejects invalid bookId (not UUID)', () => {
    const result = createAgentBookRequestSchema.safeParse({
      ...validRequest,
      bookId: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });

  test('rejects concept shorter than 10 characters', () => {
    const result = createAgentBookRequestSchema.safeParse({
      ...validRequest,
      concept: 'short',
    });
    expect(result.success).toBe(false);
  });

  test('rejects concept longer than 2000 characters', () => {
    const result = createAgentBookRequestSchema.safeParse({
      ...validRequest,
      concept: 'a'.repeat(2001),
    });
    expect(result.success).toBe(false);
  });

  test('accepts concept at minimum length (10 chars)', () => {
    const result = createAgentBookRequestSchema.safeParse({
      ...validRequest,
      concept: 'A dragon!!',
    });
    expect(result.success).toBe(true);
  });

  test('accepts concept at maximum length (2000 chars)', () => {
    const result = createAgentBookRequestSchema.safeParse({
      ...validRequest,
      concept: 'A'.repeat(2000),
    });
    expect(result.success).toBe(true);
  });

  test('rejects invalid moment density', () => {
    const result = createAgentBookRequestSchema.safeParse({
      ...validRequest,
      options: { momentDensity: 'extreme' },
    });
    expect(result.success).toBe(false);
  });

  test('rejects invalid video format', () => {
    const result = createAgentBookRequestSchema.safeParse({
      ...validRequest,
      options: { videoFormat: '4:3' },
    });
    expect(result.success).toBe(false);
  });

  test('accepts request without options (uses defaults)', () => {
    const result = createAgentBookRequestSchema.safeParse(validRequest);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.options).toBeUndefined();
    }
  });
});

// =============================================================================
// Export Studio Pipeline Request Schema
// =============================================================================

describe('exportStudioPipelineRequestSchema', () => {
  const validBookId = '550e8400-e29b-41d4-a716-446655440000';

  test('accepts valid request with bookId only', () => {
    const result = exportStudioPipelineRequestSchema.safeParse({ bookId: validBookId });
    expect(result.success).toBe(true);
  });

  test('accepts valid request with options', () => {
    const result = exportStudioPipelineRequestSchema.safeParse({
      bookId: validBookId,
      options: {
        momentDensity: 'standard',
      },
    });
    expect(result.success).toBe(true);
  });

  test('rejects missing bookId', () => {
    const result = exportStudioPipelineRequestSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  test('rejects invalid bookId', () => {
    const result = exportStudioPipelineRequestSchema.safeParse({ bookId: 'not-a-uuid' });
    expect(result.success).toBe(false);
  });
});

// =============================================================================
// Timeline Pipeline Request Schema
// =============================================================================

describe('timelinePipelineRequestSchema', () => {
  const validBookId = '550e8400-e29b-41d4-a716-446655440000';

  test('accepts valid request with bookId only', () => {
    const result = timelinePipelineRequestSchema.safeParse({ bookId: validBookId });
    expect(result.success).toBe(true);
  });

  test('accepts valid request with options', () => {
    const result = timelinePipelineRequestSchema.safeParse({
      bookId: validBookId,
      options: {
        enableAnimationVariants: false,
        enableKaraoke: true,
        videoFormat: '9:16',
      },
    });
    expect(result.success).toBe(true);
  });

  test('rejects invalid videoFormat', () => {
    const result = timelinePipelineRequestSchema.safeParse({
      bookId: validBookId,
      options: { videoFormat: '4:3' },
    });
    expect(result.success).toBe(false);
  });
});
