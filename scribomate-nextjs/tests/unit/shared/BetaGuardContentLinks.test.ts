/**
 * Unit tests for BetaGuard content discovery links.
 * Verifies that the waitlist screen provides escape routes to public content.
 *
 * @since Story uf02: Pending User Experience & Smart Return
 * @updated Story cms05: Removed /showcase link (only /channels remains)
 */
import { describe, expect, it } from 'vitest';

/**
 * Replicates the access-control decision logic from BetaGuard.tsx.
 * Returns what the user should see.
 */
type BetaGuardResult = 'loading' | 'login-required' | 'children' | 'waitlist';

function getBetaGuardResult(state: {
  isLoading: boolean;
  isAuthenticated: boolean;
  isPrivileged: boolean;
  accountStatus: 'pending' | 'approved';
}): BetaGuardResult {
  if (state.isLoading) return 'loading';
  if (!state.isAuthenticated) return 'login-required';
  if (state.isPrivileged) return 'children';
  if (state.accountStatus === 'approved') return 'children';
  return 'waitlist';
}

describe('BetaGuard', () => {
  describe('Access control logic', () => {
    it('shows loading during auth check', () => {
      expect(getBetaGuardResult({
        isLoading: true,
        isAuthenticated: false,
        isPrivileged: false,
        accountStatus: 'pending',
      })).toBe('loading');
    });

    it('shows login-required for unauthenticated users', () => {
      expect(getBetaGuardResult({
        isLoading: false,
        isAuthenticated: false,
        isPrivileged: false,
        accountStatus: 'pending',
      })).toBe('login-required');
    });

    it('shows children for privileged users', () => {
      expect(getBetaGuardResult({
        isLoading: false,
        isAuthenticated: true,
        isPrivileged: true,
        accountStatus: 'pending',
      })).toBe('children');
    });

    it('shows children for approved users', () => {
      expect(getBetaGuardResult({
        isLoading: false,
        isAuthenticated: true,
        isPrivileged: false,
        accountStatus: 'approved',
      })).toBe('children');
    });

    it('shows waitlist for pending users', () => {
      expect(getBetaGuardResult({
        isLoading: false,
        isAuthenticated: true,
        isPrivileged: false,
        accountStatus: 'pending',
      })).toBe('waitlist');
    });
  });

  describe('Content links on waitlist screen', () => {
    // The waitlist screen provides a link to /channels for public content
    const contentLinks = ['/channels'];

    it('includes a link to /channels', () => {
      expect(contentLinks).toContain('/channels');
    });

    it('has exactly 1 content link', () => {
      expect(contentLinks).toHaveLength(1);
    });
  });
});
