/**
 * Tests for buildPreviousSectionsBlock prompt helper.
 */

import { describe, it, expect } from 'vitest';
import { buildPreviousSectionsBlock } from '@/lib/ai/prompts/illustration/shared/previousSectionsContext';
import type { PreviousSectionContext } from '@/shared/types/tti.scene.types';

describe('buildPreviousSectionsBlock', () => {
  it('should return empty string for undefined', () => {
    expect(buildPreviousSectionsBlock(undefined)).toBe('');
  });

  it('should return empty string for empty array', () => {
    expect(buildPreviousSectionsBlock([])).toBe('');
  });

  it('should format a single section with moments', () => {
    const sections: PreviousSectionContext[] = [
      {
        sectionIndex: 0,
        title: 'Der Aufbruch',
        moments: [
          {
            title: 'Die Waldlichtung',
            description: 'Romy explores the sunlit clearing.',
            sceneLocation: { id: 'forest-clearing', name: 'The Forest Clearing', description: 'A sunlit clearing.' },
            sceneElements: [
              { name: 'moss-covered ground', visualDescription: 'dark green moss', category: 'environment' },
            ],
            characterIds: ['char-001'],
            mood: 'serene',
          },
        ],
      },
    ];

    const result = buildPreviousSectionsBlock(sections);

    expect(result).toContain('PREVIOUSLY EXTRACTED MOMENTS');
    expect(result).toContain('Section 1: "Der Aufbruch"');
    expect(result).toContain('Moment 0: "Die Waldlichtung"');
    expect(result).toContain('Description: Romy explores the sunlit clearing.');
    expect(result).toContain('Location: forest-clearing ("The Forest Clearing")');
    expect(result).toContain('moss-covered ground [environment]');
    expect(result).toContain('Characters: char-001');
    expect(result).toContain('Mood: serene');
  });

  it('should handle multiple sections', () => {
    const sections: PreviousSectionContext[] = [
      {
        sectionIndex: 0,
        title: 'Chapter 1',
        moments: [{ title: 'M1', description: 'desc1' }],
      },
      {
        sectionIndex: 1,
        title: 'Chapter 2',
        moments: [{ title: 'M2', description: 'desc2' }],
      },
    ];

    const result = buildPreviousSectionsBlock(sections);
    expect(result).toContain('Section 1: "Chapter 1"');
    expect(result).toContain('Section 2: "Chapter 2"');
  });

  it('should handle moments without optional fields', () => {
    const sections: PreviousSectionContext[] = [
      {
        sectionIndex: 0,
        title: 'Chapter 1',
        moments: [
          {
            title: 'Simple Moment',
            description: 'A basic scene.',
          },
        ],
      },
    ];

    const result = buildPreviousSectionsBlock(sections);
    expect(result).toContain('Moment 0: "Simple Moment"');
    expect(result).toContain('Description: A basic scene.');
    expect(result).not.toContain('Location:');
    expect(result).not.toContain('Elements:');
    expect(result).not.toContain('Characters:');
    expect(result).not.toContain('Mood:');
  });

  it('should handle empty sceneElements array', () => {
    const sections: PreviousSectionContext[] = [
      {
        sectionIndex: 0,
        title: 'Ch1',
        moments: [
          {
            title: 'M1',
            description: 'desc',
            sceneElements: [],
          },
        ],
      },
    ];

    const result = buildPreviousSectionsBlock(sections);
    expect(result).not.toContain('Elements:');
  });

  it('should handle empty characterIds array', () => {
    const sections: PreviousSectionContext[] = [
      {
        sectionIndex: 0,
        title: 'Ch1',
        moments: [
          {
            title: 'M1',
            description: 'desc',
            characterIds: [],
          },
        ],
      },
    ];

    const result = buildPreviousSectionsBlock(sections);
    expect(result).not.toContain('Characters:');
  });
});
