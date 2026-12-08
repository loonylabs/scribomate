/**
 * Tests for EPUB Auto-Split Algorithm
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { describe, test, expect } from 'vitest';
import {
  autoSplitSectionsToPages,
  AUTO_SPLIT_VERSION,
  type AutoSplitInput,
} from '@/lib/services/epub/epubAutoSplit';
import type { IllustrationData } from '@/shared/types/tti.types';
import type {
  SectionIllustration,
  SectionMoment,
} from '@/shared/types/tti.moment.types';

// ─── Test Helpers ────────────────────────────────────────

function createSection(id: string, name: string, content: string) {
  return {
    id,
    name,
    rewrite: { content },
  };
}

function createEmptySection(id: string) {
  return {
    id,
    name: 'Empty Section',
    rewrite: null,
    selectedDraft: null,
  };
}

function createMoment(
  id: string,
  opts: { hasImage?: boolean; storagePath?: string; aspectRatio?: '1:1' | '16:9' } = {}
): SectionMoment {
  return {
    id,
    title: `Moment ${id}`,
    description: `Description for ${id}`,
    image: opts.hasImage !== false
      ? {
          storagePath: opts.storagePath ?? `images/${id}.jpg`,
          imageUrl: `https://example.com/${id}.jpg`,
          prompt: 'test prompt',
          generatedAt: '2025-01-01T00:00:00Z',
          aspectRatio: opts.aspectRatio ?? '1:1',
        }
      : undefined,
    aspectRatio: opts.aspectRatio ?? '1:1',
  };
}

function createIllustrationData(
  sections: Record<string, SectionIllustration>
): IllustrationData {
  return {
    sections,
  };
}

// ─── Tests ───────────────────────────────────────────────

describe('autoSplitSectionsToPages', () => {
  test('splits section with 3 paragraphs and 2 images into 3 pages', () => {
    const sections = [
      createSection('s1', 'Chapter 1', 'Paragraph one.\n\nParagraph two.\n\nParagraph three.'),
    ];

    const illustrationData = createIllustrationData({
      s1: { moments: [createMoment('m1'), createMoment('m2')] },
    });

    const selectedMoments = { s1: ['m1', 'm2'] };

    const result = autoSplitSectionsToPages({ sections, illustrationData, selectedMoments });

    expect(result.pages).toHaveLength(3);
    expect(result.pages[0].template).toBe('image-top');
    expect(result.pages[0].imageUrl).toBe('https://example.com/m1.jpg');
    expect(result.pages[1].template).toBe('image-top');
    expect(result.pages[1].imageUrl).toBe('https://example.com/m2.jpg');
    expect(result.pages[2].template).toBe('text-only');
    expect(result.pages[2].imageUrl).toBeUndefined();
  });

  test('assigns section title to first page of each section', () => {
    const sections = [
      createSection('s1', 'Chapter 1', 'First paragraph.\n\nSecond paragraph.'),
      createSection('s2', 'Chapter 2', 'Third paragraph.'),
    ];

    const result = autoSplitSectionsToPages({
      sections,
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.pages[0].title).toBe('Chapter 1');
    expect(result.pages[1].title).toBeUndefined();
    expect(result.pages[2].title).toBe('Chapter 2');
  });

  test('handles empty sections gracefully', () => {
    const sections = [createEmptySection('s1')];

    const result = autoSplitSectionsToPages({
      sections,
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.pages).toHaveLength(0);
  });

  test('handles sections without images (all text-only)', () => {
    const sections = [
      createSection('s1', 'Chapter 1', 'Para one.\n\nPara two.'),
    ];

    const result = autoSplitSectionsToPages({
      sections,
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.pages).toHaveLength(2);
    expect(result.pages.every((p) => p.template === 'text-only')).toBe(true);
    expect(result.pages.every((p) => !p.imageUrl)).toBe(true);
  });

  test('generates deterministic page IDs', () => {
    const input: AutoSplitInput = {
      sections: [
        createSection('s1', 'Chapter 1', 'Para one.\n\nPara two.'),
      ],
      illustrationData: null,
      selectedMoments: {},
    };

    const r1 = autoSplitSectionsToPages(input);
    const r2 = autoSplitSectionsToPages(input);

    expect(r1.pages.map((p) => p.id)).toEqual(r2.pages.map((p) => p.id));
    expect(r1.pages[0].id).toBe('s1-p0');
    expect(r1.pages[1].id).toBe('s1-p1');
  });

  test('page numbers are sequential starting from 1', () => {
    const sections = [
      createSection('s1', 'Ch1', 'Para A.\n\nPara B.'),
      createSection('s2', 'Ch2', 'Para C.'),
    ];

    const result = autoSplitSectionsToPages({
      sections,
      illustrationData: null,
      selectedMoments: {},
    });

    result.pages.forEach((page, i) => {
      expect(page.pageNumber).toBe(i + 1);
    });
  });

  test('preserves moment references on pages with images', () => {
    const sections = [
      createSection('s1', 'Chapter 1', 'First paragraph.'),
    ];

    const illustrationData = createIllustrationData({
      s1: {
        moments: [
          createMoment('m1', { storagePath: 'img/m1.jpg', aspectRatio: '16:9' }),
        ],
      },
    });

    const result = autoSplitSectionsToPages({
      sections,
      illustrationData,
      selectedMoments: { s1: ['m1'] },
    });

    expect(result.pages).toHaveLength(1);
    const page = result.pages[0];
    expect(page.momentId).toBe('m1');
    expect(page.imageUrl).toBe('https://example.com/m1.jpg');
    expect(page.imageStoragePath).toBe('img/m1.jpg');
    expect(page.imageAspectRatio).toBe('16:9');
  });

  test('sets autoSplitVersion correctly', () => {
    const result = autoSplitSectionsToPages({
      sections: [createSection('s1', 'Ch1', 'Some text.')],
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.autoSplitVersion).toBe(AUTO_SPLIT_VERSION);
  });

  test('skips moments without images', () => {
    const sections = [
      createSection('s1', 'Ch1', 'Para one.\n\nPara two.'),
    ];

    const illustrationData = createIllustrationData({
      s1: {
        moments: [
          createMoment('m1', { hasImage: false }),
          createMoment('m2', { hasImage: true }),
        ],
      },
    });

    // Both selected but m1 has no image
    const result = autoSplitSectionsToPages({
      sections,
      illustrationData,
      selectedMoments: { s1: ['m1', 'm2'] },
    });

    // m1 has no image so it's skipped — m2 maps to first paragraph
    expect(result.pages[0].template).toBe('image-top');
    expect(result.pages[0].momentId).toBe('m2');
    expect(result.pages[1].template).toBe('text-only');
  });

  test('handles section with only whitespace content', () => {
    const sections = [
      createSection('s1', 'Empty', '   \n\n   \n\n   '),
    ];

    const result = autoSplitSectionsToPages({
      sections,
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.pages).toHaveLength(0);
  });

  test('uses selectedDraft when rewrite is null', () => {
    const sections = [
      {
        id: 's1',
        name: 'Chapter 1',
        rewrite: null,
        selectedDraft: { content: 'Draft paragraph one.\n\nDraft paragraph two.' },
      },
    ];

    const result = autoSplitSectionsToPages({
      sections,
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.pages).toHaveLength(2);
    expect(result.pages[0].text).toBe('Draft paragraph one.');
  });

  test('handles multiple sections correctly', () => {
    const sections = [
      createSection('s1', 'Chapter 1', 'Para A.'),
      createSection('s2', 'Chapter 2', 'Para B.\n\nPara C.'),
      createSection('s3', 'Chapter 3', 'Para D.'),
    ];

    const result = autoSplitSectionsToPages({
      sections,
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.pages).toHaveLength(4);
    expect(result.pages[0].sectionId).toBe('s1');
    expect(result.pages[1].sectionId).toBe('s2');
    expect(result.pages[2].sectionId).toBe('s2');
    expect(result.pages[3].sectionId).toBe('s3');
    expect(result.pages.map((p) => p.pageNumber)).toEqual([1, 2, 3, 4]);
  });

  test('respects selectedMoments order', () => {
    const sections = [
      createSection('s1', 'Ch1', 'P1.\n\nP2.\n\nP3.'),
    ];

    const illustrationData = createIllustrationData({
      s1: {
        moments: [
          createMoment('m1'),
          createMoment('m2'),
          createMoment('m3'),
        ],
      },
    });

    // Select in reverse order
    const result = autoSplitSectionsToPages({
      sections,
      illustrationData,
      selectedMoments: { s1: ['m3', 'm1'] },
    });

    expect(result.pages[0].momentId).toBe('m3');
    expect(result.pages[1].momentId).toBe('m1');
    expect(result.pages[2].template).toBe('text-only');
  });
});
