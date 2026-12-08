/**
 * Unit tests for API Response Helpers
 *
 * Tests the centralized response utilities in src/lib/api/responses.ts
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  successResponse,
  errorResponse,
  errors,
  handleAPIError,
  validationError,
  ErrorCodes,
  paginatedResponse,
} from '@/lib/api/responses';
import { AuthenticationError } from '@/lib/api/auth';
import { QuotaExceededError } from '@/lib/quota/errors';

// Mock the logger to avoid console output during tests
vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('API Response Helpers', () => {
  describe('successResponse', () => {
    it('creates a success response with data', async () => {
      const data = { id: '123', name: 'Test' };
      const response = successResponse(data);

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toEqual({
        success: true,
        data: { id: '123', name: 'Test' },
      });
    });

    it('includes meta when provided', async () => {
      const data = [{ id: '1' }, { id: '2' }];
      const meta = { page: 1, total: 100, limit: 10 };
      const response = successResponse(data, meta);

      const body = await response.json();
      expect(body).toEqual({
        success: true,
        data: [{ id: '1' }, { id: '2' }],
        meta: { page: 1, total: 100, limit: 10 },
      });
    });

    it('does not include meta when undefined', async () => {
      const response = successResponse({ foo: 'bar' });

      const body = await response.json();
      expect(body).not.toHaveProperty('meta');
    });

    it('uses custom status code when provided', async () => {
      const response = successResponse({ created: true }, undefined, 201);

      expect(response.status).toBe(201);
    });

    it('handles null data', async () => {
      const response = successResponse(null);

      const body = await response.json();
      expect(body).toEqual({
        success: true,
        data: null,
      });
    });

    it('handles array data', async () => {
      const data = ['item1', 'item2', 'item3'];
      const response = successResponse(data);

      const body = await response.json();
      expect(body).toEqual({
        success: true,
        data: ['item1', 'item2', 'item3'],
      });
    });
  });

  describe('errorResponse', () => {
    it('creates an error response with code and message', async () => {
      const response = errorResponse('CUSTOM_ERROR', 'Something went wrong', 400);

      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body).toEqual({
        success: false,
        error: {
          code: 'CUSTOM_ERROR',
          message: 'Something went wrong',
        },
      });
    });

    it('includes details when provided', async () => {
      const response = errorResponse('VALIDATION_ERROR', 'Invalid input', 400, {
        field: 'email',
        reason: 'Must be a valid email address',
      });

      const body = await response.json();
      expect(body.error.details).toEqual({
        field: 'email',
        reason: 'Must be a valid email address',
      });
    });

    it('does not include details when undefined', async () => {
      const response = errorResponse('NOT_FOUND', 'Resource not found', 404);

      const body = await response.json();
      expect(body.error).not.toHaveProperty('details');
    });
  });

  describe('errors factory', () => {
    describe('unauthorized', () => {
      it('returns 401 with correct message', async () => {
        const response = errors.unauthorized();

        expect(response.status).toBe(401);
        const body = await response.json();
        expect(body).toEqual({
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required',
          },
        });
      });
    });

    describe('forbidden', () => {
      it('returns 403 with default message', async () => {
        const response = errors.forbidden();

        expect(response.status).toBe(403);
        const body = await response.json();
        expect(body.error.code).toBe('FORBIDDEN');
        expect(body.error.message).toBe('Insufficient permissions');
      });

      it('returns 403 with custom message', async () => {
        const response = errors.forbidden('Admin access required');

        const body = await response.json();
        expect(body.error.message).toBe('Admin access required');
      });
    });

    describe('notFound', () => {
      it('returns 404 with resource name', async () => {
        const response = errors.notFound('Book');

        expect(response.status).toBe(404);
        const body = await response.json();
        expect(body).toEqual({
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: 'Book not found',
          },
        });
      });
    });

    describe('validation', () => {
      it('returns 400 with message', async () => {
        const response = errors.validation('Email is required');

        expect(response.status).toBe(400);
        const body = await response.json();
        expect(body.error.code).toBe('VALIDATION_ERROR');
        expect(body.error.message).toBe('Email is required');
      });

      it('includes field details when provided', async () => {
        const response = errors.validation('Invalid input', {
          fields: ['email', 'password'],
        });

        const body = await response.json();
        expect(body.error.details).toEqual({ fields: ['email', 'password'] });
      });
    });

    describe('invalidRequest', () => {
      it('returns 400 with message', async () => {
        const response = errors.invalidRequest('Malformed JSON');

        expect(response.status).toBe(400);
        const body = await response.json();
        expect(body.error.code).toBe('INVALID_REQUEST');
        expect(body.error.message).toBe('Malformed JSON');
      });
    });

    describe('insufficientCredits', () => {
      it('returns 402 with both creditsRemaining and creditsRequired', async () => {
        const response = errors.insufficientCredits(50, 100);

        expect(response.status).toBe(402);
        const body = await response.json();
        expect(body).toEqual({
          success: false,
          error: {
            code: 'INSUFFICIENT_CREDITS',
            message: 'Not enough credits',
            details: {
              creditsRemaining: 50,
              creditsRequired: 100,
            },
          },
        });
      });
    });

    describe('conflict', () => {
      it('returns 409 with message', async () => {
        const response = errors.conflict('Resource already exists');

        expect(response.status).toBe(409);
        const body = await response.json();
        expect(body.error.code).toBe('CONFLICT');
        expect(body.error.message).toBe('Resource already exists');
      });
    });

    describe('internal', () => {
      it('returns 500 with default message', async () => {
        const response = errors.internal();

        expect(response.status).toBe(500);
        const body = await response.json();
        expect(body).toEqual({
          success: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Internal server error',
          },
        });
      });

      it('returns 500 with custom message', async () => {
        const response = errors.internal('Database connection failed');

        const body = await response.json();
        expect(body.error.message).toBe('Database connection failed');
      });
    });

    describe('serviceUnavailable', () => {
      it('returns 503 with default message', async () => {
        const response = errors.serviceUnavailable();

        expect(response.status).toBe(503);
        const body = await response.json();
        expect(body.error.code).toBe('SERVICE_UNAVAILABLE');
        expect(body.error.message).toBe('Service temporarily unavailable');
      });

      it('returns 503 with custom message', async () => {
        const response = errors.serviceUnavailable('AI service is down');

        const body = await response.json();
        expect(body.error.message).toBe('AI service is down');
      });
    });
  });

  describe('handleAPIError', () => {
    const defaultContext = {
      routeName: 'test-route',
      apiPath: 'api/test.GET',
    };

    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('returns 401 for AuthenticationError', async () => {
      const error = new AuthenticationError('Not logged in');
      const response = handleAPIError(error, defaultContext);

      expect(response.status).toBe(401);
      const body = await response.json();
      expect(body.error.code).toBe('UNAUTHORIZED');
      expect(body.error.message).toBe('Authentication required');
    });

    it('returns 402 for QuotaExceededError', async () => {
      const error = new QuotaExceededError('user-123', 25, 100);
      const response = handleAPIError(error, defaultContext);

      expect(response.status).toBe(402);
      const body = await response.json();
      expect(body.error.code).toBe('INSUFFICIENT_CREDITS');
      expect(body.error.details?.creditsRemaining).toBe(25);
      expect(body.error.details?.creditsRequired).toBe(100);
    });

    it('returns 500 for generic Error with message in development', async () => {
      // In development (default for tests), error message is exposed
      const error = new Error('Something unexpected happened');
      const response = handleAPIError(error, defaultContext);

      expect(response.status).toBe(500);
      const body = await response.json();
      expect(body.error.code).toBe('INTERNAL_ERROR');
      // In dev mode, message is exposed
      expect(body.error.message).toBe('Something unexpected happened');
    });

    it('returns 500 with generic message in production (F-002)', async () => {
      // Temporarily set NODE_ENV to production using vi.stubEnv
      vi.stubEnv('NODE_ENV', 'production');

      try {
        const error = new Error('Database connection failed: secret-host.db.com');
        const response = handleAPIError(error, defaultContext);

        expect(response.status).toBe(500);
        const body = await response.json();
        expect(body.error.code).toBe('INTERNAL_ERROR');
        // In production, internal details are hidden (F-002 security fix)
        expect(body.error.message).toBe('Internal server error');
        expect(body.error.message).not.toContain('secret-host');
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('returns 500 for non-Error objects', async () => {
      const error = 'string error';
      const response = handleAPIError(error, defaultContext);

      expect(response.status).toBe(500);
      const body = await response.json();
      expect(body.error.message).toBe('Unknown error');
    });

    it('returns 500 for null/undefined errors', async () => {
      const response = handleAPIError(null, defaultContext);

      expect(response.status).toBe(500);
      const body = await response.json();
      expect(body.error.message).toBe('Unknown error');
    });
  });

  describe('validationError (deprecated)', () => {
    it('returns 400 with message', async () => {
      const response = validationError('Name is required');

      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.message).toBe('Name is required');
    });
  });

  describe('ErrorCodes', () => {
    it('contains all expected error codes', () => {
      expect(ErrorCodes.UNAUTHORIZED).toBe('UNAUTHORIZED');
      expect(ErrorCodes.FORBIDDEN).toBe('FORBIDDEN');
      expect(ErrorCodes.NOT_FOUND).toBe('NOT_FOUND');
      expect(ErrorCodes.CONFLICT).toBe('CONFLICT');
      expect(ErrorCodes.VALIDATION_ERROR).toBe('VALIDATION_ERROR');
      expect(ErrorCodes.INVALID_REQUEST).toBe('INVALID_REQUEST');
      expect(ErrorCodes.INSUFFICIENT_CREDITS).toBe('INSUFFICIENT_CREDITS');
      expect(ErrorCodes.QUOTA_EXCEEDED).toBe('QUOTA_EXCEEDED');
      expect(ErrorCodes.INTERNAL_ERROR).toBe('INTERNAL_ERROR');
      expect(ErrorCodes.SERVICE_UNAVAILABLE).toBe('SERVICE_UNAVAILABLE');
    });
  });

  describe('paginatedResponse', () => {
    it('returns paginated data with correct structure', async () => {
      const data = [{ id: 1 }, { id: 2 }];
      const pagination = { page: 1, limit: 20, offset: 0 };
      const total = 50;

      const response = paginatedResponse(data, pagination, total);

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.success).toBe(true);
      expect(body.data).toEqual(data);
      expect(body.meta.pagination).toBeDefined();
    });

    it('calculates pagination metadata correctly', async () => {
      const data = Array.from({ length: 10 }, (_, i) => ({ id: i }));
      const pagination = { page: 2, limit: 10, offset: 10 };
      const total = 35;

      const response = paginatedResponse(data, pagination, total);
      const body = await response.json();

      expect(body.meta.pagination.page).toBe(2);
      expect(body.meta.pagination.limit).toBe(10);
      expect(body.meta.pagination.offset).toBe(10);
      expect(body.meta.pagination.total).toBe(35);
      expect(body.meta.pagination.totalPages).toBe(4); // ceil(35/10)
      expect(body.meta.pagination.hasMore).toBe(true); // page 2 of 4
    });

    it('handles empty data array', async () => {
      const data: unknown[] = [];
      const pagination = { page: 1, limit: 20, offset: 0 };
      const total = 0;

      const response = paginatedResponse(data, pagination, total);
      const body = await response.json();

      expect(body.success).toBe(true);
      expect(body.data).toEqual([]);
      expect(body.meta.pagination.total).toBe(0);
      expect(body.meta.pagination.totalPages).toBe(1); // min 1 page
      expect(body.meta.pagination.hasMore).toBe(false);
    });

    it('handles last page correctly', async () => {
      const data = [{ id: 41 }, { id: 42 }];
      const pagination = { page: 3, limit: 20, offset: 40 };
      const total = 42;

      const response = paginatedResponse(data, pagination, total);
      const body = await response.json();

      expect(body.meta.pagination.page).toBe(3);
      expect(body.meta.pagination.totalPages).toBe(3); // ceil(42/20)
      expect(body.meta.pagination.hasMore).toBe(false);
    });

    it('accepts custom status code', async () => {
      const data = [{ id: 1 }];
      const pagination = { page: 1, limit: 20, offset: 0 };

      const response = paginatedResponse(data, pagination, 1, 201);

      expect(response.status).toBe(201);
    });

    it('preserves data types', async () => {
      interface Book {
        id: string;
        title: string;
        pages: number;
      }
      const data: Book[] = [
        { id: 'b1', title: 'Book One', pages: 100 },
        { id: 'b2', title: 'Book Two', pages: 200 },
      ];
      const pagination = { page: 1, limit: 10, offset: 0 };

      const response = paginatedResponse(data, pagination, 2);
      const body = await response.json();

      expect(body.data[0].id).toBe('b1');
      expect(body.data[0].title).toBe('Book One');
      expect(body.data[0].pages).toBe(100);
    });
  });
});
