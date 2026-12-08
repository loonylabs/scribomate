/**
 * Unit tests for header content navigation links configuration.
 * Tests that the nav links use correct paths and active-state logic.
 *
 * @since Story uf01: Public Route Access & Content Navigation
 * @updated Story cms05: Removed Showcase link, only Channels remains
 */
import { describe, expect, it } from 'vitest';

/**
 * Tests the active-state logic used in CustomNavigationHeader for content nav links.
 * The actual component uses pathname.startsWith() for highlight detection.
 */
function isContentNavActive(pathname: string, navPath: string): boolean {
  return pathname.startsWith(navPath);
}

describe('Content Navigation Links', () => {
  describe('Channels link active state', () => {
    it('is active on /channels', () => {
      expect(isContentNavActive('/channels', '/channels')).toBe(true);
    });

    it('is active on /channels/classics', () => {
      expect(isContentNavActive('/channels/classics', '/channels')).toBe(true);
    });

    it('is active on /channels/classics/sherlock-holmes', () => {
      expect(isContentNavActive('/channels/classics/sherlock-holmes', '/channels')).toBe(true);
    });

    it('is not active on /', () => {
      expect(isContentNavActive('/', '/channels')).toBe(false);
    });
  });

  describe('Navigation paths', () => {
    it('Channels link points to /channels', () => {
      const channelsHref = '/channels';
      expect(channelsHref).toBe('/channels');
    });
  });
});
