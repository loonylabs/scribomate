/**
 * Unit tests for escapeLikePattern utility
 *
 * Tests the LIKE pattern escaping function that prevents
 * SQL pattern injection attacks (F-001).
 *
 * @see src/lib/utils/escapeLikePattern.ts
 */

import { describe, it, expect } from 'vitest';
import { escapeLikePattern } from '@/lib/utils/escapeLikePattern';

describe('escapeLikePattern', () => {
  describe('basic escaping', () => {
    it('escapes percent sign (%)', () => {
      expect(escapeLikePattern('admin%test')).toBe('admin\\%test');
    });

    it('escapes underscore (_)', () => {
      expect(escapeLikePattern('admin_test')).toBe('admin\\_test');
    });

    it('escapes backslash (\\)', () => {
      expect(escapeLikePattern('admin\\test')).toBe('admin\\\\test');
    });

    it('escapes all special characters in combination', () => {
      expect(escapeLikePattern('%_\\')).toBe('\\%\\_\\\\');
    });
  });

  describe('escape order', () => {
    it('escapes backslash before other characters', () => {
      // Input: \%
      // Expected: \\% (backslash escaped first, then % is just a literal after \)
      // But since we escape % too: \\\%
      const result = escapeLikePattern('\\%');
      expect(result).toBe('\\\\\\%');
    });

    it('handles complex sequences correctly', () => {
      // Input: test%_\value
      // Expected: test\%\_\\value
      expect(escapeLikePattern('test%_\\value')).toBe('test\\%\\_\\\\value');
    });
  });

  describe('no-op cases', () => {
    it('returns empty string for empty input', () => {
      expect(escapeLikePattern('')).toBe('');
    });

    it('returns same string when no special characters', () => {
      expect(escapeLikePattern('admin')).toBe('admin');
    });

    it('does not modify normal text', () => {
      expect(escapeLikePattern('john.doe@example.com')).toBe('john.doe@example.com');
    });

    it('preserves spaces', () => {
      expect(escapeLikePattern('hello world')).toBe('hello world');
    });

    it('preserves unicode characters', () => {
      expect(escapeLikePattern('müller')).toBe('müller');
    });
  });

  describe('security scenarios (F-001)', () => {
    it('prevents wildcard-only search attack', () => {
      // Attacker tries to match all records with just %
      const maliciousInput = '%';
      const escaped = escapeLikePattern(maliciousInput);
      expect(escaped).toBe('\\%');
      // This will search for literal % character, not wildcard
    });

    it('prevents single-char wildcard attack', () => {
      // Attacker tries to use _ for single character matching
      const maliciousInput = 'admin_';
      const escaped = escapeLikePattern(maliciousInput);
      expect(escaped).toBe('admin\\_');
    });

    it('prevents combined wildcard attack', () => {
      // Attacker tries: %admin%
      const maliciousInput = '%admin%';
      const escaped = escapeLikePattern(maliciousInput);
      expect(escaped).toBe('\\%admin\\%');
    });

    it('handles real attack vector from F-001', () => {
      // From the security review: query "%" was matching all records
      const attackVector = '%';
      const safe = escapeLikePattern(attackVector);

      // When used in: .ilike(`%${safe}%`)
      // Result: .ilike('%\%%') - searches for literal % character
      expect(safe).toBe('\\%');
    });
  });

  describe('edge cases', () => {
    it('handles multiple consecutive special chars', () => {
      expect(escapeLikePattern('%%%')).toBe('\\%\\%\\%');
      expect(escapeLikePattern('___')).toBe('\\_\\_\\_');
    });

    it('handles mixed consecutive special chars', () => {
      expect(escapeLikePattern('%_%')).toBe('\\%\\_\\%');
    });

    it('handles special chars at start and end', () => {
      expect(escapeLikePattern('%test%')).toBe('\\%test\\%');
      expect(escapeLikePattern('_test_')).toBe('\\_test\\_');
    });

    it('handles very long strings', () => {
      const longString = 'a'.repeat(10000) + '%' + 'b'.repeat(10000);
      const result = escapeLikePattern(longString);
      expect(result).toBe('a'.repeat(10000) + '\\%' + 'b'.repeat(10000));
    });
  });
});
