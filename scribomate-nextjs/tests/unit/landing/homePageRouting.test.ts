/**
 * Unit tests for home page 3-way routing logic.
 * Tests the user-state → landing-page-variant decision logic.
 *
 * @since Story uf02: Pending User Experience & Smart Return
 */
import { describe, expect, it } from 'vitest';

type AccountStatus = 'pending' | 'approved';

interface UserState {
  user: object | null;
  accountStatus: AccountStatus;
  isPrivileged: boolean;
}

type LandingVariant = 'unauth' | 'unauth-with-banner' | 'auth';

/**
 * Replicates the routing logic from page.tsx HomePageContent.
 * Returns which landing page variant should be shown.
 */
function getHomePageVariant(state: UserState): LandingVariant {
  // 1. Not authenticated — marketing landing
  if (!state.user) {
    return 'unauth';
  }

  // 2. Admin/Moderator — always see dashboard
  if (state.isPrivileged) {
    return 'auth';
  }

  // 3. Approved — dashboard
  if (state.accountStatus === 'approved') {
    return 'auth';
  }

  // 4. Pending — marketing landing + waitlist banner
  return 'unauth-with-banner';
}

describe('Home Page 3-Way Routing', () => {
  describe('Anonymous users', () => {
    it('sees LandingPageUnauth without banner', () => {
      const variant = getHomePageVariant({
        user: null,
        accountStatus: 'pending',
        isPrivileged: false,
      });
      expect(variant).toBe('unauth');
    });
  });

  describe('Pending users', () => {
    it('sees LandingPageUnauth with waitlist banner', () => {
      const variant = getHomePageVariant({
        user: { id: '123' },
        accountStatus: 'pending',
        isPrivileged: false,
      });
      expect(variant).toBe('unauth-with-banner');
    });
  });

  describe('Approved users', () => {
    it('sees LandingPageAuth', () => {
      const variant = getHomePageVariant({
        user: { id: '123' },
        accountStatus: 'approved',
        isPrivileged: false,
      });
      expect(variant).toBe('auth');
    });
  });

  describe('Privileged users (admin/moderator)', () => {
    it('admin with pending status sees LandingPageAuth (bypass)', () => {
      const variant = getHomePageVariant({
        user: { id: '123' },
        accountStatus: 'pending',
        isPrivileged: true,
      });
      expect(variant).toBe('auth');
    });

    it('admin with approved status sees LandingPageAuth', () => {
      const variant = getHomePageVariant({
        user: { id: '123' },
        accountStatus: 'approved',
        isPrivileged: true,
      });
      expect(variant).toBe('auth');
    });

    it('moderator with pending status sees LandingPageAuth (bypass)', () => {
      const variant = getHomePageVariant({
        user: { id: '456' },
        accountStatus: 'pending',
        isPrivileged: true,
      });
      expect(variant).toBe('auth');
    });
  });
});
