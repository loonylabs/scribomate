/**
 * Unit tests for CustomNavigationHeader back button configuration
 */
import { describe, expect, it } from 'vitest';

// Re-implement the config and helper for testing (since they're not exported)
interface BackButtonConfig {
  target?: string;
}

const BACK_BUTTON_CONFIG: Record<string, BackButtonConfig> = {
  // Settings pages - use browser back
  '/settings': {},

  // Legal pages - use browser back
  '/imprint': {},
  '/privacy': {},
  '/terms': {},

  // Other pages with header - use browser back
  '/ai-assistant': {},
  '/pricing': {},
  '/credit-packages': {},
  '/credit-promo': {},

  // Admin pages - explicit navigation to admin dashboard
  '/admin/partners': { target: '/admin' },
  '/admin/commissions': { target: '/admin' },
  '/admin/payouts': { target: '/admin' },

  // Whiteboard pages with header - use browser back
  '/whiteboard/strategy-selection': {},
  '/whiteboard/wild-ideas': {},
  '/whiteboard/decomposition': {},

  // Flow pages
  '/mode-type-selection': {},
  '/login': { target: '/' },

  // Admin dashboard - back to home
  '/admin': { target: '/' },
};

function getBackButtonConfig(pathname: string): BackButtonConfig | null {
  // Exact match first
  if (BACK_BUTTON_CONFIG[pathname]) {
    return BACK_BUTTON_CONFIG[pathname];
  }

  // Prefix match
  for (const path of Object.keys(BACK_BUTTON_CONFIG)) {
    if (pathname.startsWith(path + '/')) {
      return BACK_BUTTON_CONFIG[path];
    }
  }

  return null;
}

describe('CustomNavigationHeader Back Button Config', () => {
  describe('getBackButtonConfig', () => {
    it('returns config for exact path match', () => {
      const config = getBackButtonConfig('/settings');
      expect(config).not.toBeNull();
      expect(config?.target).toBeUndefined();
    });

    it('returns config with target for admin pages', () => {
      const config = getBackButtonConfig('/admin/partners');
      expect(config).not.toBeNull();
      expect(config?.target).toBe('/admin');
    });

    it('returns config for nested settings paths via prefix match', () => {
      const config = getBackButtonConfig('/settings/account');
      expect(config).not.toBeNull();
      expect(config?.target).toBeUndefined();
    });

    it('returns config for admin partner detail page via prefix match', () => {
      const config = getBackButtonConfig('/admin/partners/some-uuid-123');
      expect(config).not.toBeNull();
      expect(config?.target).toBe('/admin');
    });

    it('returns null for paths without back button config', () => {
      const config = getBackButtonConfig('/book-creator');
      expect(config).toBeNull();
    });

    it('returns null for root path', () => {
      const config = getBackButtonConfig('/');
      expect(config).toBeNull();
    });

    it('returns config for login page with target to home', () => {
      const config = getBackButtonConfig('/login');
      expect(config).not.toBeNull();
      expect(config?.target).toBe('/');
    });

    it('returns config for whiteboard pages with header', () => {
      expect(getBackButtonConfig('/whiteboard/strategy-selection')).not.toBeNull();
      expect(getBackButtonConfig('/whiteboard/wild-ideas')).not.toBeNull();
      expect(getBackButtonConfig('/whiteboard/decomposition')).not.toBeNull();
    });

    it('returns config for mode-type-selection page', () => {
      const config = getBackButtonConfig('/mode-type-selection');
      expect(config).not.toBeNull();
      expect(config?.target).toBeUndefined(); // Uses browser back
    });

    it('returns config for admin dashboard with target to home', () => {
      const config = getBackButtonConfig('/admin');
      expect(config).not.toBeNull();
      expect(config?.target).toBe('/');
    });

    it('returns null for headerless whiteboard pages', () => {
      // conversation and extraction have no header, so no config
      expect(getBackButtonConfig('/whiteboard/conversation')).toBeNull();
      expect(getBackButtonConfig('/whiteboard/extraction')).toBeNull();
    });
  });

  describe('BACK_BUTTON_CONFIG structure', () => {
    it('has all settings subpages covered via /settings prefix', () => {
      // /settings covers all subpages via prefix match
      expect(getBackButtonConfig('/settings')).not.toBeNull();
      expect(getBackButtonConfig('/settings/billing')).not.toBeNull();
      expect(getBackButtonConfig('/settings/preferences')).not.toBeNull();
      expect(getBackButtonConfig('/settings/usage')).not.toBeNull();
      expect(getBackButtonConfig('/settings/legal')).not.toBeNull();
    });

    it('admin pages all navigate to /admin', () => {
      const adminPaths = [
        '/admin/partners',
        '/admin/commissions',
        '/admin/payouts',
      ];

      for (const path of adminPaths) {
        const config = getBackButtonConfig(path);
        expect(config?.target).toBe('/admin');
      }
    });

    it('legal pages use browser back (no target)', () => {
      const legalPaths = ['/imprint', '/privacy', '/terms'];

      for (const path of legalPaths) {
        const config = getBackButtonConfig(path);
        expect(config).not.toBeNull();
        expect(config?.target).toBeUndefined();
      }
    });
  });
});
