/**
 * TTI Types Unit Tests
 *
 * Tests for type definitions and error classes.
 */

import { describe, test, expect } from 'vitest';
import type {
  IllustrationData,
  TTIGenerationRequest,
  TTIGenerationResult,
} from '@/shared/types/tti.types';
import { TTIOperationError } from '@/shared/types/tti.helpers';
import type { IllustrationCharacter } from '@/shared/types/tti.character.types';
import type { SectionImage } from '@/shared/types/tti.moment.types';

describe('TTI Types', () => {
  describe('IllustrationData', () => {
    test('should accept valid structure with characters (R40 slim overlay)', () => {
      const data: IllustrationData = {
        characters: [
          {
            id: 'char-uuid-1',
            entityId: 'entity-1',
            source: 'mira-cards',
            defaultRender: {
              visualDescription: 'A brave young girl with red hair',
              image: {
                storagePath: 'user-123/book-456/characters/char-uuid-1.png',
                imageUrl: 'https://example.com/image.png',
                prompt: 'A brave young girl with red hair standing in a meadow',
                generatedAt: new Date().toISOString(),
              },
            },
          },
        ],
        sections: {},
      };

      expect(data.characters?.[0].defaultRender?.visualDescription).toBe(
        'A brave young girl with red hair'
      );
      expect(data.sections).toEqual({});
    });

    test('should work without characters (optional)', () => {
      const data: IllustrationData = {
        sections: {},
      };

      expect(data.characters).toBeUndefined();
    });

    test('should accept sections keyed by ID (legacy SectionImage)', () => {
      const sectionImage: SectionImage = {
        prompt: 'A magical forest scene',
        imageUrl: 'https://example.com/section1.png',
        storagePath: 'user-123/book-456/section1.png',
        generatedAt: new Date().toISOString(),
      };

      const data: IllustrationData = {
        sections: {
          'section-uuid-1': sectionImage,
          'section-uuid-2': {
            ...sectionImage,
            storagePath: 'user-123/book-456/section2.png',
          },
        },
      };

      expect(Object.keys(data.sections)).toHaveLength(2);
      // Use type assertion for legacy SectionImage access
      const section1 = data.sections['section-uuid-1'] as SectionImage;
      expect(section1.prompt).toBe('A magical forest scene');
    });
  });

  describe('IllustrationCharacter (R40 slim overlay)', () => {
    test('carries only id/entityId/source and the active render', () => {
      const character: IllustrationCharacter = {
        id: 'char-uuid-1',
        entityId: 'entity-1',
        source: 'mira-cards',
        defaultRender: {
          visualDescription: 'A fluffy orange cat with green eyes',
          image: {
            storagePath: 'user-id/book-id/characters/char-uuid-1.png',
            imageUrl: 'https://storage.example.com/signed-url',
            prompt: 'A cute fluffy orange cat with bright green eyes',
            generatedAt: '2026-01-21T10:00:00Z',
          },
        },
      };

      expect(character.defaultRender?.visualDescription).toBeTruthy();
      expect(character.defaultRender?.image?.imageUrl).toContain('https://');
      expect(character.defaultRender?.image?.storagePath).toContain('/');
      expect(character.defaultRender?.image?.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}/);
    });
  });

  describe('TTIGenerationRequest', () => {
    test('should accept minimal request', () => {
      const request: TTIGenerationRequest = {
        prompt: 'A magical castle at sunset',
      };

      expect(request.prompt).toBeTruthy();
      expect(request.referenceImages).toBeUndefined();
    });

    test('should accept request with reference images (multi-character)', () => {
      const request: TTIGenerationRequest = {
        prompt: 'The protagonist exploring a cave',
        referenceImages: [
          {
            base64: 'iVBORw0KGgoAAAANSUhEUg...',
            mimeType: 'image/png',
            subjectDescription: 'A brave young girl with red curly hair',
          },
        ],
        aspectRatio: '16:9',
      };

      expect(request.referenceImages?.[0].base64).toBeTruthy();
      expect(request.referenceImages?.[0].subjectDescription).toContain('girl');
      expect(request.aspectRatio).toBe('16:9');
    });

    test('should accept request with multiple reference images', () => {
      const request: TTIGenerationRequest = {
        prompt: 'The heroes meeting in the forest',
        referenceImages: [
          {
            base64: 'base64-character-1',
            mimeType: 'image/png',
            subjectDescription: 'A brave young girl with red curly hair',
          },
          {
            base64: 'base64-character-2',
            mimeType: 'image/png',
            subjectDescription: 'A wise old wizard with a long beard',
          },
        ],
      };

      expect(request.referenceImages).toHaveLength(2);
      expect(request.referenceImages?.[1].subjectDescription).toContain('wizard');
    });
  });

  describe('TTIGenerationResult', () => {
    test('should have all required usage fields', () => {
      const result: TTIGenerationResult = {
        imageBase64: 'base64-encoded-image-data',
        mimeType: 'image/png',
        storagePath: 'user-123/book-456/image.png',
        signedUrl: 'https://storage.example.com/signed?token=abc',
        usage: {
          imagesGenerated: 1,
          modelId: 'gemini-flash-image',
        },
      };

      expect(result.usage.imagesGenerated).toBe(1);
      expect(result.billing).toBeUndefined();
    });

    test('should include billing when available', () => {
      const result: TTIGenerationResult = {
        imageBase64: 'base64-data',
        mimeType: 'image/jpeg',
        storagePath: 'path/to/image.jpg',
        signedUrl: 'https://example.com/signed',
        usage: {
          imagesGenerated: 1,
          modelId: 'gemini-flash-image',
        },
        billing: {
          cost: 0.04,
          currency: 'USD',
        },
      };

      expect(result.billing?.cost).toBe(0.04);
      expect(result.billing?.currency).toBe('USD');
    });
  });

  describe('TTIOperationError', () => {
    test('should create error with code', () => {
      const error = new TTIOperationError(
        'Failed to generate image',
        'PROVIDER_ERROR'
      );

      expect(error.message).toBe('Failed to generate image');
      expect(error.code).toBe('PROVIDER_ERROR');
      expect(error.name).toBe('TTIOperationError');
      expect(error.cause).toBeUndefined();
    });

    test('should preserve cause when provided', () => {
      const originalError = new Error('Network timeout');
      const error = new TTIOperationError(
        'Image generation failed',
        'PROVIDER_ERROR',
        originalError
      );

      expect(error.cause).toBe(originalError);
      expect(error.cause?.message).toBe('Network timeout');
    });

    test('should be instance of Error', () => {
      const error = new TTIOperationError('Test error', 'INVALID_REQUEST');

      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(TTIOperationError);
    });
  });
});
