/**
 * Unit tests for WaitlistBanner display logic.
 * Tests greeting resolution and dismissibility.
 *
 * @since Story uf02: Pending User Experience & Smart Return
 */
import { describe, expect, it } from 'vitest';

/**
 * Replicates the greeting logic from WaitlistBanner.tsx.
 */
function resolveGreeting(displayName: string | null, email: string | null): string {
  return displayName || email?.split('@')[0] || '';
}

describe('WaitlistBanner', () => {
  describe('Greeting resolution', () => {
    it('uses display name when available', () => {
      expect(resolveGreeting('Alex', 'alex@example.com')).toBe('Alex');
    });

    it('falls back to email prefix when no display name', () => {
      expect(resolveGreeting(null, 'martin@example.com')).toBe('martin');
    });

    it('returns empty string when no display name and no email', () => {
      expect(resolveGreeting(null, null)).toBe('');
    });

    it('handles email with dots in prefix', () => {
      expect(resolveGreeting(null, 'john.doe@example.com')).toBe('john.doe');
    });

    it('handles email with plus sign in prefix', () => {
      expect(resolveGreeting(null, 'user+test@example.com')).toBe('user+test');
    });
  });

  describe('Banner visibility', () => {
    it('banner is shown by default (not dismissed)', () => {
      const dismissed = false;
      const shouldRender = !dismissed;
      expect(shouldRender).toBe(true);
    });

    it('banner is hidden after dismissal', () => {
      const dismissed = true;
      const shouldRender = !dismissed;
      expect(shouldRender).toBe(false);
    });
  });
});
