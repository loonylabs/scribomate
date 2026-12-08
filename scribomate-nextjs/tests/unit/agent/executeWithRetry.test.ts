/**
 * Tests for executeWithRetry shared helper
 *
 * @since Pipeline Split v1.0
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { executeWithRetry } from '@/lib/services/agent/shared/executeWithRetry';

describe('executeWithRetry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('returns result on first try success', async () => {
    const fn = vi.fn().mockResolvedValue('success');
    const { result, retryAttempts } = await executeWithRetry(fn, {
      maxRetries: 3,
      label: 'test',
    });

    expect(result).toBe('success');
    expect(retryAttempts).toBe(0);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test('retries on failure and succeeds', async () => {
    let attempt = 0;
    const fn = vi.fn().mockImplementation(async () => {
      attempt++;
      if (attempt < 3) throw new Error('Transient');
      return 'recovered';
    });

    const { result, retryAttempts } = await executeWithRetry(fn, {
      maxRetries: 3,
      label: 'test',
    });

    expect(result).toBe('recovered');
    expect(retryAttempts).toBe(2);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  test('throws after all retries exhausted', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('Permanent'));

    await expect(
      executeWithRetry(fn, { maxRetries: 3, label: 'test' })
    ).rejects.toThrow('Permanent');

    expect(fn).toHaveBeenCalledTimes(3);
  });

  test('calls onWarning for retried attempts', async () => {
    let attempt = 0;
    const fn = vi.fn().mockImplementation(async () => {
      attempt++;
      if (attempt < 2) throw new Error('Transient');
      return 'ok';
    });

    const warnings: string[] = [];
    await executeWithRetry(fn, {
      maxRetries: 3,
      label: 'test',
      onWarning: (msg) => warnings.push(msg),
    });

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('Transient');
  });

  test('single retry config — no retry on failure', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('Fail'));

    await expect(
      executeWithRetry(fn, { maxRetries: 1, label: 'test' })
    ).rejects.toThrow('Fail');

    expect(fn).toHaveBeenCalledTimes(1);
  });
});
