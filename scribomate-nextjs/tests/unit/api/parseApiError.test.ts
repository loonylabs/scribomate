/**
 * Unit tests for parseApiError + InsufficientCreditsError + asInsufficientCredits.
 */

import { describe, it, expect } from 'vitest';
import {
  parseApiErrorBody,
  parseApiErrorResponse,
  asInsufficientCredits,
  InsufficientCreditsError,
} from '@/lib/api/parseApiError';

describe('parseApiErrorBody', () => {
  it('parses 402 + INSUFFICIENT_CREDITS into discriminated insufficient-credits', () => {
    const result = parseApiErrorBody(402, {
      success: false,
      error: {
        code: 'INSUFFICIENT_CREDITS',
        message: 'Not enough credits',
        details: { creditsRequired: 44336, creditsRemaining: 0 },
      },
    });
    expect(result).toEqual({
      kind: 'insufficient-credits',
      creditsRequired: 44336,
      creditsRemaining: 0,
    });
  });

  it('coerces string credit values into numbers', () => {
    const result = parseApiErrorBody(402, {
      error: {
        code: 'INSUFFICIENT_CREDITS',
        details: { creditsRequired: '100', creditsRemaining: '5' },
      },
    });
    expect(result).toEqual({
      kind: 'insufficient-credits',
      creditsRequired: 100,
      creditsRemaining: 5,
    });
  });

  it('returns unknown for 402 without the INSUFFICIENT_CREDITS code', () => {
    const result = parseApiErrorBody(402, {
      error: { code: 'OTHER', message: 'Foo' },
    });
    expect(result.kind).toBe('unknown');
    if (result.kind === 'unknown') {
      expect(result.status).toBe(402);
      expect(result.message).toBe('Foo');
    }
  });

  it('returns unknown with HTTP fallback for malformed body', () => {
    const result = parseApiErrorBody(500, null);
    expect(result).toEqual({
      kind: 'unknown',
      status: 500,
      message: 'HTTP 500',
    });
  });

  it('returns unknown for non-402 even if code matches', () => {
    const result = parseApiErrorBody(400, {
      error: { code: 'INSUFFICIENT_CREDITS' },
    });
    expect(result.kind).toBe('unknown');
  });
});

describe('parseApiErrorResponse', () => {
  it('consumes a Response and returns ApiError', async () => {
    const response = new Response(
      JSON.stringify({
        error: {
          code: 'INSUFFICIENT_CREDITS',
          details: { creditsRequired: 10, creditsRemaining: 0 },
        },
      }),
      { status: 402, headers: { 'Content-Type': 'application/json' } }
    );
    const result = await parseApiErrorResponse(response);
    expect(result.kind).toBe('insufficient-credits');
  });

  it('survives a non-JSON response body', async () => {
    const response = new Response('<html>oops</html>', { status: 500 });
    const result = await parseApiErrorResponse(response);
    expect(result).toEqual({
      kind: 'unknown',
      status: 500,
      message: 'HTTP 500',
    });
  });
});

describe('InsufficientCreditsError', () => {
  it('is an Error and preserves instanceof across throw/catch', () => {
    try {
      throw new InsufficientCreditsError(100, 5);
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
      expect(err).toBeInstanceOf(InsufficientCreditsError);
      if (err instanceof InsufficientCreditsError) {
        expect(err.creditsRequired).toBe(100);
        expect(err.creditsRemaining).toBe(5);
        expect(err.kind).toBe('insufficient-credits');
      }
    }
  });
});

describe('asInsufficientCredits', () => {
  it('narrows InsufficientCreditsError instances', () => {
    const result = asInsufficientCredits(new InsufficientCreditsError(42, 7));
    expect(result).toEqual({ creditsRequired: 42, creditsRemaining: 7 });
  });

  it('narrows discriminated-union ApiError payloads', () => {
    const result = asInsufficientCredits({
      kind: 'insufficient-credits',
      creditsRequired: 100,
      creditsRemaining: 0,
    });
    expect(result).toEqual({ creditsRequired: 100, creditsRemaining: 0 });
  });

  it('returns null for generic Error', () => {
    expect(asInsufficientCredits(new Error('boom'))).toBeNull();
  });

  it('returns null for unknown ApiError kind', () => {
    expect(
      asInsufficientCredits({ kind: 'unknown', status: 500, message: 'x' })
    ).toBeNull();
  });

  it('returns null for null/undefined/string', () => {
    expect(asInsufficientCredits(null)).toBeNull();
    expect(asInsufficientCredits(undefined)).toBeNull();
    expect(asInsufficientCredits('error')).toBeNull();
  });
});
