/**
 * Test helper for mocking `useInsufficientCreditsToast`.
 *
 * Previously there was the anti-pattern `vi.mock(... () => () => false)`,
 * which silently bypassed the 402 branch in tests — the new code paths were
 * effectively untested. This helper exports a vi.fn() mock that tests can
 * both mock and assert on.
 *
 * Usage in test files:
 * ```ts
 * import { mockNotifyCredits, mockInsufficientCreditsToastModule } from
 *   '../../_helpers/insufficientCreditsToast.mock';
 *
 * vi.mock(
 *   '@/lib/hooks/useInsufficientCreditsToast',
 *   mockInsufficientCreditsToastModule
 * );
 *
 * beforeEach(() => mockNotifyCredits.mockClear());
 *
 * it('shows central toast on 402', async () => {
 *   // ... trigger 402 ...
 *   expect(mockNotifyCredits).toHaveBeenCalledWith(
 *     expect.any(InsufficientCreditsError)
 *   );
 * });
 * ```
 */

import { vi } from 'vitest';

/**
 * The mocked `notifyCredits` function. Returns `true` by default (simulates
 * "credits-error handled, caller can short-circuit"). Override per test with
 * `mockNotifyCredits.mockReturnValueOnce(false)` when needed.
 */
export const mockNotifyCredits = vi.fn().mockReturnValue(true);

/**
 * Factory for `vi.mock('@/lib/hooks/useInsufficientCreditsToast', ...)`.
 */
export const mockInsufficientCreditsToastModule = () => ({
  useInsufficientCreditsToast: () => mockNotifyCredits,
});
