/**
 * Tests for moment metadata parsers (shared across UseCases).
 */

import { describe, it, expect } from 'vitest';
import {
  parseSceneElements,
  parseSceneLocation,
  parseRawRefMoments,
  resolveRefMoments,
  isLegacyMomentRef,
} from '@/usecases/ai-usecases/illustration/shared/momentMetadataParsers';
import type { PreviousSectionContext, MomentRef, LegacyMomentRef } from '@/shared/types/tti.scene.types';

// ============================================
// parseSceneElements
// ============================================

describe('parseSceneElements', () => {
  it('should parse valid array of scene elements', () => {
    const result = parseSceneElements([
      { name: 'moss-covered ground', visualDescription: 'dark green moss on damp earth', category: 'environment' },
      { name: 'terracotta pot', visualDescription: 'reddish-brown clay pot with cracks', category: 'object' },
    ]);
    expect(result).toEqual({
      sceneElements: [
        { name: 'moss-covered ground', visualDescription: 'dark green moss on damp earth', category: 'environment' },
        { name: 'terracotta pot', visualDescription: 'reddish-brown clay pot with cracks', category: 'object' },
      ],
    });
  });

  it('should return empty object for empty array', () => {
    expect(parseSceneElements([])).toEqual({});
  });

  it('should return empty object for null/undefined', () => {
    expect(parseSceneElements(null)).toEqual({});
    expect(parseSceneElements(undefined)).toEqual({});
  });

  it('should return empty object for non-array', () => {
    expect(parseSceneElements('hello')).toEqual({});
    expect(parseSceneElements(42)).toEqual({});
  });

  it('should default invalid category to "object"', () => {
    const result = parseSceneElements([
      { name: 'magic orb', visualDescription: 'glowing blue sphere', category: 'invalid-category' },
    ]);
    expect(result).toEqual({
      sceneElements: [
        { name: 'magic orb', visualDescription: 'glowing blue sphere', category: 'object' },
      ],
    });
  });

  it('should filter out entries with missing name', () => {
    const result = parseSceneElements([
      { visualDescription: 'no name here', category: 'object' },
      { name: 'valid', visualDescription: 'valid desc', category: 'lighting' },
    ]);
    expect(result).toEqual({
      sceneElements: [
        { name: 'valid', visualDescription: 'valid desc', category: 'lighting' },
      ],
    });
  });

  it('should filter out entries with missing visualDescription', () => {
    const result = parseSceneElements([
      { name: 'no desc', category: 'object' },
      { name: 'valid', visualDescription: 'valid desc', category: 'texture' },
    ]);
    expect(result).toEqual({
      sceneElements: [
        { name: 'valid', visualDescription: 'valid desc', category: 'texture' },
      ],
    });
  });

  it('should filter out entries with empty name after trim', () => {
    const result = parseSceneElements([
      { name: '   ', visualDescription: 'desc', category: 'object' },
    ]);
    expect(result).toEqual({});
  });

  it('should cap at 10 elements', () => {
    const items = Array.from({ length: 15 }, (_, i) => ({
      name: `element-${i}`,
      visualDescription: `desc-${i}`,
      category: 'object',
    }));
    const result = parseSceneElements(items);
    expect('sceneElements' in result).toBe(true);
    if ('sceneElements' in result) {
      expect(result.sceneElements).toHaveLength(10);
    }
  });

  it('should accept all valid categories', () => {
    const categories = ['character', 'object', 'environment', 'lighting', 'texture'];
    const items = categories.map((cat) => ({
      name: `el-${cat}`,
      visualDescription: `desc-${cat}`,
      category: cat,
    }));
    const result = parseSceneElements(items);
    expect('sceneElements' in result).toBe(true);
    if ('sceneElements' in result) {
      expect(result.sceneElements.map((e) => e.category)).toEqual(categories);
    }
  });
});

// ============================================
// parseSceneLocation
// ============================================

describe('parseSceneLocation', () => {
  it('should parse valid scene location', () => {
    const result = parseSceneLocation({
      id: 'forest-clearing',
      name: 'The Forest Clearing',
      description: 'A sunlit clearing surrounded by tall pines.',
    });
    expect(result).toEqual({
      sceneLocation: {
        id: 'forest-clearing',
        name: 'The Forest Clearing',
        description: 'A sunlit clearing surrounded by tall pines.',
      },
    });
  });

  it('should return empty object for null/undefined', () => {
    expect(parseSceneLocation(null)).toEqual({});
    expect(parseSceneLocation(undefined)).toEqual({});
  });

  it('should return empty object for non-object', () => {
    expect(parseSceneLocation('hello')).toEqual({});
    expect(parseSceneLocation(42)).toEqual({});
  });

  it('should return empty object when id is missing', () => {
    expect(parseSceneLocation({ name: 'Test', description: 'desc' })).toEqual({});
  });

  it('should return empty object when name is missing', () => {
    expect(parseSceneLocation({ id: 'test', description: 'desc' })).toEqual({});
  });

  it('should normalize id to slug', () => {
    const result = parseSceneLocation({
      id: 'The Dark Forest',
      name: 'The Dark Forest',
      description: 'desc',
    });
    expect(result).toEqual({
      sceneLocation: {
        id: 'the-dark-forest',
        name: 'The Dark Forest',
        description: 'desc',
      },
    });
  });

  it('should strip special characters from slug', () => {
    const result = parseSceneLocation({
      id: "König's Castle!!",
      name: 'Castle',
      description: '',
    });
    expect('sceneLocation' in result).toBe(true);
    if ('sceneLocation' in result) {
      expect(result.sceneLocation.id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('should handle empty description gracefully', () => {
    const result = parseSceneLocation({
      id: 'test',
      name: 'Test',
      description: '',
    });
    expect(result).toEqual({
      sceneLocation: { id: 'test', name: 'Test', description: '' },
    });
  });
});

// ============================================
// parseRawRefMoments
// ============================================

describe('parseRawRefMoments', () => {
  it('should parse valid reference moments', () => {
    const result = parseRawRefMoments([
      { sectionIndex: 0, momentIndex: 2, reason: 'same forest clearing' },
      { sectionIndex: 1, momentIndex: 0, reason: 'same characters' },
    ]);
    expect(result).toEqual({
      rawRefMoments: [
        { sectionIndex: 0, momentIndex: 2, reason: 'same forest clearing' },
        { sectionIndex: 1, momentIndex: 0, reason: 'same characters' },
      ],
    });
  });

  it('should return empty object for empty array', () => {
    expect(parseRawRefMoments([])).toEqual({});
  });

  it('should return empty object for null/undefined', () => {
    expect(parseRawRefMoments(null)).toEqual({});
    expect(parseRawRefMoments(undefined)).toEqual({});
  });

  it('should filter out entries with non-numeric sectionIndex', () => {
    const result = parseRawRefMoments([
      { sectionIndex: 'zero', momentIndex: 1, reason: 'test' },
      { sectionIndex: 0, momentIndex: 1, reason: 'valid' },
    ]);
    expect(result).toEqual({
      rawRefMoments: [{ sectionIndex: 0, momentIndex: 1, reason: 'valid' }],
    });
  });

  it('should filter out entries with non-numeric momentIndex', () => {
    const result = parseRawRefMoments([
      { sectionIndex: 0, momentIndex: 'first', reason: 'test' },
    ]);
    expect(result).toEqual({});
  });

  it('should default missing reason to empty string', () => {
    const result = parseRawRefMoments([
      { sectionIndex: 0, momentIndex: 0 },
    ]);
    expect(result).toEqual({
      rawRefMoments: [{ sectionIndex: 0, momentIndex: 0, reason: '' }],
    });
  });

  it('should handle reason as non-string gracefully', () => {
    const result = parseRawRefMoments([
      { sectionIndex: 0, momentIndex: 0, reason: 42 },
    ]);
    expect(result).toEqual({
      rawRefMoments: [{ sectionIndex: 0, momentIndex: 0, reason: '' }],
    });
  });
});

// ============================================
// resolveRefMoments
// ============================================

describe('resolveRefMoments', () => {
  const previousSections: PreviousSectionContext[] = [
    {
      sectionIndex: 0,
      sectionId: 'section-aaa',
      title: 'Chapter 1',
      moments: [
        { id: 'moment-001', title: 'Opening', description: 'The hero arrives.' },
        { id: 'moment-002', title: 'Discovery', description: 'A hidden door.' },
      ],
    },
    {
      sectionIndex: 1,
      sectionId: 'section-bbb',
      title: 'Chapter 2',
      moments: [
        { id: 'moment-003', title: 'The Chase', description: 'Running through the woods.' },
      ],
    },
  ];

  it('should resolve cross-section refs to ID-based MomentRef', () => {
    const rawRefs: LegacyMomentRef[] = [
      { sectionIndex: 0, momentIndex: 1, reason: 'same hidden door' },
      { sectionIndex: 1, momentIndex: 0, reason: 'same forest' },
    ];

    const resolved = resolveRefMoments(rawRefs, previousSections);

    expect(resolved).toEqual([
      { momentId: 'moment-002', sectionId: 'section-aaa', reason: 'same hidden door' },
      { momentId: 'moment-003', sectionId: 'section-bbb', reason: 'same forest' },
    ]);
  });

  it('should silently drop refs with out-of-bounds sectionIndex', () => {
    const rawRefs: LegacyMomentRef[] = [
      { sectionIndex: 5, momentIndex: 0, reason: 'nonexistent section' },
    ];

    const resolved = resolveRefMoments(rawRefs, previousSections);
    expect(resolved).toEqual([]);
  });

  it('should silently drop refs with out-of-bounds momentIndex', () => {
    const rawRefs: LegacyMomentRef[] = [
      { sectionIndex: 0, momentIndex: 99, reason: 'nonexistent moment' },
    ];

    const resolved = resolveRefMoments(rawRefs, previousSections);
    expect(resolved).toEqual([]);
  });

  it('should resolve same-batch (intra-section) refs', () => {
    const rawRefs: LegacyMomentRef[] = [
      { sectionIndex: 2, momentIndex: 0, reason: 'first moment same section' },
    ];

    const sameBatchMoments = [
      { id: 'moment-new-1', momentIndex: 0 },
      { id: 'moment-new-2', momentIndex: 1 },
    ];

    const resolved = resolveRefMoments(
      rawRefs,
      previousSections,
      sameBatchMoments,
      'section-ccc',
      2,
    );

    expect(resolved).toEqual([
      { momentId: 'moment-new-1', sectionId: 'section-ccc', reason: 'first moment same section' },
    ]);
  });

  it('should silently drop same-batch refs with out-of-bounds momentIndex', () => {
    const rawRefs: LegacyMomentRef[] = [
      { sectionIndex: 2, momentIndex: 5, reason: 'nonexistent' },
    ];

    const sameBatchMoments = [{ id: 'moment-new-1', momentIndex: 0 }];

    const resolved = resolveRefMoments(rawRefs, previousSections, sameBatchMoments, 'section-ccc', 2);
    expect(resolved).toEqual([]);
  });

  it('should return empty array when no previousSections and no sameBatch', () => {
    const rawRefs: LegacyMomentRef[] = [
      { sectionIndex: 0, momentIndex: 0, reason: 'test' },
    ];

    const resolved = resolveRefMoments(rawRefs);
    expect(resolved).toEqual([]);
  });

  it('should handle empty rawRefs', () => {
    const resolved = resolveRefMoments([], previousSections);
    expect(resolved).toEqual([]);
  });

  it('should drop refs to sections missing sectionId', () => {
    const sectionsWithoutId: PreviousSectionContext[] = [
      { sectionIndex: 0, title: 'No ID Section', moments: [{ id: 'moment-x', title: 'M', description: 'D' }] },
    ];

    const rawRefs: LegacyMomentRef[] = [{ sectionIndex: 0, momentIndex: 0, reason: 'test' }];
    const resolved = resolveRefMoments(rawRefs, sectionsWithoutId);
    expect(resolved).toEqual([]);
  });

  it('should drop refs to moments missing id', () => {
    const sectionsWithoutMomentId: PreviousSectionContext[] = [
      { sectionIndex: 0, sectionId: 'section-x', title: 'Has ID', moments: [{ title: 'M', description: 'D' }] },
    ];

    const rawRefs: LegacyMomentRef[] = [{ sectionIndex: 0, momentIndex: 0, reason: 'test' }];
    const resolved = resolveRefMoments(rawRefs, sectionsWithoutMomentId);
    expect(resolved).toEqual([]);
  });
});

// ============================================
// isLegacyMomentRef
// ============================================

describe('isLegacyMomentRef', () => {
  it('should return true for legacy index-based ref', () => {
    const legacy: LegacyMomentRef = { sectionIndex: 0, momentIndex: 1, reason: 'test' };
    expect(isLegacyMomentRef(legacy)).toBe(true);
  });

  it('should return false for new ID-based ref', () => {
    const modern: MomentRef = { momentId: 'abc', sectionId: 'def', reason: 'test' };
    expect(isLegacyMomentRef(modern)).toBe(false);
  });

  it('should return false for hybrid object with momentId', () => {
    // An object that has both old and new fields — momentId takes precedence
    const hybrid = { sectionIndex: 0, momentIndex: 1, momentId: 'abc', sectionId: 'def', reason: 'test' };
    expect(isLegacyMomentRef(hybrid as any)).toBe(false);
  });
});
