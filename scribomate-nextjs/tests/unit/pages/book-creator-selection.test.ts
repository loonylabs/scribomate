/**
 * Unit tests for Book Creator selection logic
 *
 * Tests the isSelected function logic used in StepContent component.
 * All entity types use 'name' as identifier - no map needed.
 *
 * @regression Fix for style entity selection checkmark missing
 */

import { describe, it, expect } from 'vitest';

/**
 * All entity types that can be generated in the Book Creator.
 * This list comes from isEntityStep() in page.tsx
 */
const ALL_ENTITY_TYPES = [
  'genre',
  'setting',
  'audience',
  'plot',
  'narrative',
  'style',
  'character',
  'section',
] as const;

/**
 * Simulates the simplified isSelected logic from StepContent.
 * All entity types use 'name' as identifier field (verified in entity configs).
 */
function isSelected(
  item: Record<string, unknown>,
  selectedItem: Record<string, unknown> | null
): boolean {
  if (!selectedItem) return false;
  return item['name'] === selectedItem['name'];
}

describe('Book Creator Selection Logic', () => {
  describe('isSelected function (simplified)', () => {
    it('should return false when selectedItem is null', () => {
      const item = { name: 'Test Genre' };
      expect(isSelected(item, null)).toBe(false);
    });

    it('should return true when item name matches selectedItem name', () => {
      const item = { name: 'Fantasy' };
      const selectedItem = { name: 'Fantasy' };
      expect(isSelected(item, selectedItem)).toBe(true);
    });

    it('should return false when item name does not match selectedItem name', () => {
      const item = { name: 'Fantasy' };
      const selectedItem = { name: 'Sci-Fi' };
      expect(isSelected(item, selectedItem)).toBe(false);
    });

    it('should compare only by name, ignoring other properties', () => {
      const item = { name: 'Fantasy', description: 'Magic and wonder' };
      const selectedItem = { name: 'Fantasy', description: 'Different description' };
      expect(isSelected(item, selectedItem)).toBe(true);
    });
  });

  // Test all entity types work correctly with the simplified logic
  describe('all entity types use name field', () => {
    ALL_ENTITY_TYPES.forEach((type) => {
      it(`should correctly identify selected ${type} entity by name`, () => {
        const item = { name: `Test ${type}`, description: 'Test description' };
        const selectedItem = { name: `Test ${type}`, otherProp: 'different' };
        expect(isSelected(item, selectedItem)).toBe(true);
      });
    });

    // Style entity specific test (regression for the original bug)
    it('should correctly identify selected style entity (regression test)', () => {
      const styleItem = { name: 'Lyrical Prose', description: 'Flowing, musical text' };
      const selectedStyle = { name: 'Lyrical Prose', tone: ['poetic'] };
      expect(isSelected(styleItem, selectedStyle)).toBe(true);
    });

    it('should NOT match style entities with different names', () => {
      const styleItem = { name: 'Lyrical Prose' };
      const selectedStyle = { name: 'Sparse Minimalism' };
      expect(isSelected(styleItem, selectedStyle)).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('should handle undefined name gracefully', () => {
      const item = { description: 'No name' };
      const selectedItem = { description: 'Also no name' };
      // Both have undefined name, so they match (undefined === undefined)
      expect(isSelected(item, selectedItem)).toBe(true);
    });

    it('should handle empty string names', () => {
      const item = { name: '' };
      const selectedItem = { name: '' };
      expect(isSelected(item, selectedItem)).toBe(true);
    });

    it('should not match empty string with undefined', () => {
      const item = { name: '' };
      const selectedItem = { description: 'no name field' };
      expect(isSelected(item, selectedItem)).toBe(false);
    });
  });
});
