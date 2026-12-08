/**
 * TTI Character Helper Tests
 *
 * Tests for IllustrationCharacter helper functions
 * that support multi-character illustration.
 *
 * @since Multi-Character Feature v1.0
 */

import { describe, it, expect } from 'vitest';
import { getPrimaryCharacter, hasCharacters } from '@/shared/types/tti.helpers';
import type { IllustrationData } from '@/shared/types/tti.types';
import type { IllustrationCharacter } from '@/shared/types/tti.character.types';

describe('TTI Character Helpers', () => {
  describe('getPrimaryCharacter', () => {
    it('should return first character from characters array', () => {
      const characters: IllustrationCharacter[] = [
        {
          id: 'char-1',
          entityId: 'entity-emma',
          source: 'whiteboard',
          defaultRender: { visualDescription: 'A young girl with red hair.' },
        },
        {
          id: 'char-2',
          entityId: 'entity-max',
          source: 'whiteboard',
          defaultRender: { visualDescription: 'A boy with glasses.' },
        },
      ];

      const illustration: IllustrationData = {

        characters,
        sections: {},
      };

      const result = getPrimaryCharacter(illustration);

      expect(result).not.toBeNull();
      expect(result?.id).toBe('char-1');
      expect(result?.entityId).toBe('entity-emma');
    });

    it('should return null if characters array is empty', () => {
      const illustration: IllustrationData = {

        characters: [],
        sections: {},
      };

      const result = getPrimaryCharacter(illustration);
      expect(result).toBeNull();
    });

    it('should return null if no illustration data', () => {
      const result = getPrimaryCharacter(undefined);
      expect(result).toBeNull();
    });

    it('should return null if characters not defined', () => {
      const illustration: IllustrationData = {

        sections: {},
      };

      const result = getPrimaryCharacter(illustration);
      expect(result).toBeNull();
    });
  });

  describe('hasCharacters', () => {
    it('should return true if characters array has entries', () => {
      const illustration: IllustrationData = {

        characters: [
          { id: '1', source: 'whiteboard', defaultRender: { visualDescription: 'Test' } },
        ],
        sections: {},
      };

      expect(hasCharacters(illustration)).toBe(true);
    });

    it('should return false if characters array is empty', () => {
      const illustration: IllustrationData = {

        characters: [],
        sections: {},
      };

      expect(hasCharacters(illustration)).toBe(false);
    });

    it('should return false if characters not defined', () => {
      const illustration: IllustrationData = {

        sections: {},
      };

      expect(hasCharacters(illustration)).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(hasCharacters(undefined)).toBe(false);
    });
  });
});
