/**
 * Tests for withValidation route wrapper
 *
 * @module tests/unit/api/withValidation
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withValidation } from '@/lib/api/validation';

// Mock the errors module
vi.mock('@/lib/api/responses', () => ({
  errors: {
    validation: vi.fn((message: string, details?: unknown) => {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message,
            details,
          },
        },
        { status: 400 }
      );
    }),
    internal: vi.fn((message?: string) => {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: message || 'An unexpected error occurred',
          },
        },
        { status: 500 }
      );
    }),
  },
  // handleAPIError is used for error routing (AuthenticationError → 401, QuotaExceededError → 402, etc.)
  handleAPIError: vi.fn(() => {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Internal server error',
        },
      },
      { status: 500 }
    );
  }),
}));

describe('withValidation', () => {
  const testSchema = z.object({
    name: z.string().min(1, 'Name is required'),
    email: z.string().email('Invalid email format'),
    age: z.number().int().min(0).optional(),
  });

  const createMockRequest = (body: unknown): NextRequest => {
    return {
      json: vi.fn().mockResolvedValue(body),
      url: 'http://localhost:3000/api/test',
    } as unknown as NextRequest;
  };

  const createMockRequestWithError = (): NextRequest => {
    return {
      json: vi.fn().mockRejectedValue(new Error('Invalid JSON')),
    } as unknown as NextRequest;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('successful validation', () => {
    it('passes validated body to handler', async () => {
      const handler = vi.fn().mockResolvedValue(
        NextResponse.json({ success: true })
      );

      const wrappedHandler = withValidation(testSchema, handler);
      const request = createMockRequest({
        name: 'John Doe',
        email: 'john@example.com',
        age: 25,
      });

      const response = await wrappedHandler(request, { params: Promise.resolve({}) });
      const data = await response.json();

      expect(data.success).toBe(true);
      expect(handler).toHaveBeenCalledWith({
        body: {
          name: 'John Doe',
          email: 'john@example.com',
          age: 25,
        },
        request,
        params: {},
      });
    });

    it('applies schema defaults', async () => {
      const schemaWithDefault = z.object({
        name: z.string(),
        status: z.string().default('active'),
      });

      const handler = vi.fn().mockResolvedValue(
        NextResponse.json({ success: true })
      );

      const wrappedHandler = withValidation(schemaWithDefault, handler);
      const request = createMockRequest({ name: 'Test' });

      await wrappedHandler(request, { params: Promise.resolve({}) });

      expect(handler).toHaveBeenCalledWith({
        body: {
          name: 'Test',
          status: 'active',
        },
        request,
        params: {},
      });
    });

    it('passes resolved params to handler', async () => {
      const handler = vi.fn().mockResolvedValue(
        NextResponse.json({ success: true })
      );

      const wrappedHandler = withValidation(testSchema, handler);
      const request = createMockRequest({
        name: 'John',
        email: 'john@example.com',
      });

      const paramsPromise = Promise.resolve({ id: '123' });

      await wrappedHandler(request, { params: paramsPromise });

      expect(handler).toHaveBeenCalledWith({
        body: { name: 'John', email: 'john@example.com' },
        request,
        params: { id: '123' },
      });
    });
  });

  describe('validation errors', () => {
    it('returns validation error for missing required field', async () => {
      const handler = vi.fn();

      const wrappedHandler = withValidation(testSchema, handler);
      const request = createMockRequest({
        email: 'john@example.com',
      });

      const response = await wrappedHandler(request, { params: Promise.resolve({}) });
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
      expect(handler).not.toHaveBeenCalled();
    });

    it('returns validation error for invalid email format', async () => {
      const handler = vi.fn();

      const wrappedHandler = withValidation(testSchema, handler);
      const request = createMockRequest({
        name: 'John',
        email: 'not-an-email',
      });

      const response = await wrappedHandler(request, { params: Promise.resolve({}) });
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
      expect(handler).not.toHaveBeenCalled();
    });

    it('returns validation error for wrong type', async () => {
      const handler = vi.fn();

      const wrappedHandler = withValidation(testSchema, handler);
      const request = createMockRequest({
        name: 'John',
        email: 'john@example.com',
        age: 'not-a-number',
      });

      const response = await wrappedHandler(request, { params: Promise.resolve({}) });
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('returns validation error for invalid JSON', async () => {
      const handler = vi.fn();

      const wrappedHandler = withValidation(testSchema, handler);
      const request = createMockRequestWithError();

      const response = await wrappedHandler(request, { params: Promise.resolve({}) });
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
      expect(data.error.message).toBe('Invalid JSON in request body');
      expect(handler).not.toHaveBeenCalled();
    });

    it('returns internal error when handler throws', async () => {
      const handler = vi.fn().mockRejectedValue(new Error('Handler error'));

      const wrappedHandler = withValidation(testSchema, handler);
      const request = createMockRequest({
        name: 'John',
        email: 'john@example.com',
      });

      const response = await wrappedHandler(request, { params: Promise.resolve({}) });
      const data = await response.json();

      expect(response.status).toBe(500);
      expect(data.error.code).toBe('INTERNAL_ERROR');
    });
  });

  describe('complex schemas', () => {
    it('validates nested objects', async () => {
      const nestedSchema = z.object({
        user: z.object({
          name: z.string(),
          profile: z.object({
            bio: z.string().optional(),
          }),
        }),
      });

      const handler = vi.fn().mockResolvedValue(
        NextResponse.json({ success: true })
      );

      const wrappedHandler = withValidation(nestedSchema, handler);
      const request = createMockRequest({
        user: {
          name: 'John',
          profile: {
            bio: 'Hello world',
          },
        },
      });

      const response = await wrappedHandler(request, { params: Promise.resolve({}) });

      expect(response.status).toBe(200);
      expect(handler).toHaveBeenCalled();
    });

    it('validates arrays', async () => {
      const arraySchema = z.object({
        tags: z.array(z.string()).min(1, 'At least one tag required'),
      });

      const handler = vi.fn().mockResolvedValue(
        NextResponse.json({ success: true })
      );

      const wrappedHandler = withValidation(arraySchema, handler);
      const request = createMockRequest({
        tags: ['a', 'b', 'c'],
      });

      const response = await wrappedHandler(request, { params: Promise.resolve({}) });

      expect(response.status).toBe(200);
      expect(handler).toHaveBeenCalled();
    });

    it('rejects empty arrays when min required', async () => {
      const arraySchema = z.object({
        tags: z.array(z.string()).min(1, 'At least one tag required'),
      });

      const handler = vi.fn();

      const wrappedHandler = withValidation(arraySchema, handler);
      const request = createMockRequest({
        tags: [],
      });

      const response = await wrappedHandler(request, { params: Promise.resolve({}) });

      expect(response.status).toBe(400);
      expect(handler).not.toHaveBeenCalled();
    });
  });
});
