/**
 * Unit tests for API Validation Utilities
 *
 * Tests the validateBody helper in src/lib/api/validation.ts
 */

import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { validateBody } from '@/lib/api/validation';

// Mock the logger to avoid console output during tests
vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('validateBody', () => {
  const testSchema = z.object({
    name: z.string().min(1, 'Name is required'),
    age: z.number().int().min(0, 'Age must be positive'),
    email: z.string().email('Invalid email').optional(),
  });

  it('returns success with parsed data for valid input', () => {
    const body = { name: 'John', age: 30 };
    const result = validateBody(body, testSchema);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ name: 'John', age: 30 });
    }
  });

  it('returns success with optional fields when provided', () => {
    const body = { name: 'John', age: 30, email: 'john@example.com' };
    const result = validateBody(body, testSchema);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('john@example.com');
    }
  });

  it('returns error response for invalid input', () => {
    const body = { name: '', age: 30 };
    const result = validateBody(body, testSchema);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.response.status).toBe(400);
    }
  });

  it('includes field-level validation issues', async () => {
    const body = { name: '', age: -5 };
    const result = validateBody(body, testSchema);

    expect(result.success).toBe(false);
    if (!result.success) {
      const responseBody = await result.response.json();
      expect(responseBody.success).toBe(false);
      expect(responseBody.error.code).toBe('VALIDATION_ERROR');
      expect(responseBody.error.details.issues).toBeInstanceOf(Array);
      expect(responseBody.error.details.issues.length).toBeGreaterThanOrEqual(2);

      // Check that issues include field paths
      const fields = responseBody.error.details.issues.map((i: { field: string }) => i.field);
      expect(fields).toContain('name');
      expect(fields).toContain('age');
    }
  });

  it('includes error messages in issues', async () => {
    const body = { name: 'John', age: 30, email: 'invalid-email' };
    const result = validateBody(body, testSchema);

    expect(result.success).toBe(false);
    if (!result.success) {
      const responseBody = await result.response.json();
      const emailIssue = responseBody.error.details.issues.find(
        (i: { field: string }) => i.field === 'email'
      );
      expect(emailIssue).toBeDefined();
      expect(emailIssue.message).toBe('Invalid email');
    }
  });

  it('includes Zod error code in issues', async () => {
    const body = { name: 'John', age: 'not-a-number' };
    const result = validateBody(body, testSchema);

    expect(result.success).toBe(false);
    if (!result.success) {
      const responseBody = await result.response.json();
      const ageIssue = responseBody.error.details.issues.find(
        (i: { field: string }) => i.field === 'age'
      );
      expect(ageIssue).toBeDefined();
      expect(ageIssue.code).toBeDefined();
    }
  });

  it('handles nested object paths', async () => {
    const nestedSchema = z.object({
      user: z.object({
        profile: z.object({
          name: z.string().min(1),
        }),
      }),
    });

    const body = { user: { profile: { name: '' } } };
    const result = validateBody(body, nestedSchema);

    expect(result.success).toBe(false);
    if (!result.success) {
      const responseBody = await result.response.json();
      const issue = responseBody.error.details.issues[0];
      expect(issue.field).toBe('user.profile.name');
    }
  });

  it('handles array index paths', async () => {
    const arraySchema = z.object({
      items: z.array(z.string().min(1)),
    });

    const body = { items: ['valid', ''] };
    const result = validateBody(body, arraySchema);

    expect(result.success).toBe(false);
    if (!result.success) {
      const responseBody = await result.response.json();
      const issue = responseBody.error.details.issues[0];
      expect(issue.field).toBe('items.1');
    }
  });

  it('transforms data according to schema', () => {
    const transformSchema = z.object({
      date: z.string().transform((val) => new Date(val)),
    });

    const body = { date: '2024-01-15' };
    const result = validateBody(body, transformSchema);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.date).toBeInstanceOf(Date);
    }
  });

  it('applies default values from schema', () => {
    const defaultSchema = z.object({
      name: z.string(),
      status: z.string().default('active'),
    });

    const body = { name: 'Test' };
    const result = validateBody(body, defaultSchema);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.status).toBe('active');
    }
  });

  it('returns error response with correct content type', async () => {
    const body = { name: '' };
    const result = validateBody(body, testSchema);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.response.headers.get('content-type')).toContain('application/json');
    }
  });
});
