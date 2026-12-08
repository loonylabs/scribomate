/**
 * Tests for EPUB Smart Auto-Paginate
 *
 * Tests the capacity-aware pagination algorithm that produces FlowEditorState.
 *
 * @since EPUB Flow Editor v2.0
 */

import { describe, test, expect } from 'vitest';
import {
  smartAutoSplit,
  TEMPLATE_CAPACITIES,
  getMomentsForSection,
  getCapacityForSplit,
  type SmartSplitInput,
} from '@/lib/services/epub/epubSmartSplit';
import type { IllustrationData } from '@/shared/types/tti.types';
import type {
  SectionIllustration,
  SectionMoment,
} from '@/shared/types/tti.moment.types';

// ─── Test Helpers ────────────────────────────────────────

function createSection(id: string, name: string, content: string) {
  return { id, name, rewrite: { content } };
}

function createMoment(
  id: string,
  opts: { hasImage?: boolean; storagePath?: string } = {}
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
          aspectRatio: '1:1',
        }
      : undefined,
    aspectRatio: '1:1',
  };
}

function createIllustrationData(
  sections: Record<string, SectionIllustration>
): IllustrationData {
  return { sections };
}

/** Create a paragraph with approximately N characters */
function makeText(chars: number): string {
  const word = 'lorem ';
  const repeats = Math.ceil(chars / word.length);
  return word.repeat(repeats).trim().slice(0, chars);
}

// ─── smartAutoSplit Tests ──────────────────────────────────

describe('smartAutoSplit', () => {
  test('single short section → one page, no breaks', () => {
    const result = smartAutoSplit({
      sections: [createSection('s1', 'Ch1', 'Short text.')],
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.version).toBe(1);
    expect(result.sections.s1).toBeDefined();
    expect(result.sections.s1.pageBreaks).toHaveLength(0);
    expect(result.sections.s1.pageConfigs[0].template).toBe('text-only');
  });

  test('long text-only section gets split at capacity', () => {
    // Create text with paragraphs that exceed text-only capacity (1500)
    const para = makeText(500);
    const content = `${para}\n\n${para}\n\n${para}\n\n${para}`;
    // 4 paragraphs × 500 = 2000 chars, capacity is 1500

    const result = smartAutoSplit({
      sections: [createSection('s1', 'Ch1', content)],
      illustrationData: null,
      selectedMoments: {},
    });

    const sectionState = result.sections.s1;
    // Should have at least 1 break (2000 > 1500)
    expect(sectionState.pageBreaks.length).toBeGreaterThanOrEqual(1);
  });

  test('section with images uses image-top capacity', () => {
    // Image-top capacity is 500, so 2 paragraphs of 300 chars should still fit in one page
    const para = makeText(300);
    const content = `${para}\n\n${para}`;

    const illustrationData = createIllustrationData({
      s1: { moments: [createMoment('m1')] },
    });

    const result = smartAutoSplit({
      sections: [createSection('s1', 'Ch1', content)],
      illustrationData,
      selectedMoments: { s1: ['m1'] },
    });

    const sectionState = result.sections.s1;
    // First page gets the image
    const firstConfig = sectionState.pageConfigs[0];
    expect(firstConfig.template).toBe('image-top');
    expect(firstConfig.momentId).toBe('m1');
    expect(firstConfig.imageUrl).toBe('https://example.com/m1.jpg');
  });

  test('skips empty sections', () => {
    const result = smartAutoSplit({
      sections: [
        createSection('s1', 'Empty', '   '),
        createSection('s2', 'Full', 'Has content.'),
      ],
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.sections.s1).toBeUndefined();
    expect(result.sections.s2).toBeDefined();
  });

  test('stores contentHash for each section', () => {
    const result = smartAutoSplit({
      sections: [createSection('s1', 'Ch1', 'Hello world.')],
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.sections.s1.contentHash).toBeDefined();
    expect(result.sections.s1.contentHash).toMatch(/^djb2:/);
  });

  test('sets activeSectionId to first section with content', () => {
    const result = smartAutoSplit({
      sections: [
        createSection('s1', 'Empty', ''),
        createSection('s2', 'Full', 'Has content.'),
      ],
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.activeSectionId).toBe('s2');
  });

  test('break IDs are unique', () => {
    const para = makeText(600);
    const content = `${para}\n\n${para}\n\n${para}`;

    const result = smartAutoSplit({
      sections: [createSection('s1', 'Ch1', content)],
      illustrationData: null,
      selectedMoments: {},
    });

    const ids = result.sections.s1.pageBreaks.map((b) => b.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  test('single paragraph larger than capacity → one page (never split within paragraph)', () => {
    const hugeParagraph = makeText(3000);

    const result = smartAutoSplit({
      sections: [createSection('s1', 'Ch1', hugeParagraph)],
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.sections.s1.pageBreaks).toHaveLength(0);
  });

  test('multiple sections each get their own state', () => {
    const result = smartAutoSplit({
      sections: [
        createSection('s1', 'Ch1', 'Text one.'),
        createSection('s2', 'Ch2', 'Text two.'),
      ],
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.sections.s1).toBeDefined();
    expect(result.sections.s2).toBeDefined();
    expect(result.sections.s1.sectionId).toBe('s1');
    expect(result.sections.s2.sectionId).toBe('s2');
  });

  test('moments without images are skipped', () => {
    const illustrationData = createIllustrationData({
      s1: {
        moments: [
          createMoment('m1', { hasImage: false }),
          createMoment('m2', { hasImage: true }),
        ],
      },
    });

    const result = smartAutoSplit({
      sections: [createSection('s1', 'Ch1', 'Some text.')],
      illustrationData,
      selectedMoments: { s1: ['m1', 'm2'] },
    });

    const config = result.sections.s1.pageConfigs[0];
    expect(config.momentId).toBe('m2');
  });

  test('uses selectedDraft when rewrite is null', () => {
    const sections = [{
      id: 's1',
      name: 'Ch1',
      rewrite: null,
      selectedDraft: { content: 'Draft content.' },
    }];

    const result = smartAutoSplit({
      sections,
      illustrationData: null,
      selectedMoments: {},
    });

    expect(result.sections.s1).toBeDefined();
    expect(result.sections.s1.pageBreaks).toHaveLength(0);
  });
});

// ─── getMomentsForSection Tests ───────────────────────────

describe('getMomentsForSection', () => {
  test('returns empty array when no illustration data', () => {
    expect(getMomentsForSection('s1', null, {})).toEqual([]);
  });

  test('returns empty array when no selected moments', () => {
    const illData = createIllustrationData({
      s1: { moments: [createMoment('m1')] },
    });

    expect(getMomentsForSection('s1', illData, {})).toEqual([]);
  });

  test('resolves selected moments in order', () => {
    const illData = createIllustrationData({
      s1: {
        moments: [createMoment('m1'), createMoment('m2'), createMoment('m3')],
      },
    });

    const result = getMomentsForSection('s1', illData, { s1: ['m3', 'm1'] });

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('m3');
    expect(result[1].id).toBe('m1');
  });

  test('skips moments without images', () => {
    const illData = createIllustrationData({
      s1: {
        moments: [
          createMoment('m1', { hasImage: false }),
          createMoment('m2'),
        ],
      },
    });

    const result = getMomentsForSection('s1', illData, { s1: ['m1', 'm2'] });

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('m2');
  });
});

// ─── TEMPLATE_CAPACITIES Tests ────────────────────────────

describe('TEMPLATE_CAPACITIES', () => {
  test('text-only has highest capacity', () => {
    expect(TEMPLATE_CAPACITIES['text-only']).toBe(1500);
  });

  test('fullscreen-overlay has lowest capacity', () => {
    expect(TEMPLATE_CAPACITIES['fullscreen-overlay']).toBe(200);
  });

  test('all templates have defined capacities', () => {
    const templates = ['text-only', 'image-top', 'image-left', 'fullscreen-overlay'] as const;
    for (const t of templates) {
      expect(TEMPLATE_CAPACITIES[t]).toBeGreaterThan(0);
    }
  });
});

// ─── getCapacityForSplit Tests ─────────────────────────────

describe('getCapacityForSplit', () => {
  test('returns default capacity when no split specified', () => {
    expect(getCapacityForSplit('image-top')).toBe(500);
    expect(getCapacityForSplit('image-left')).toBe(600);
    expect(getCapacityForSplit('text-only')).toBe(1500);
  });

  test('returns default capacity when split is undefined', () => {
    expect(getCapacityForSplit('image-top', undefined)).toBe(500);
  });

  test('smaller image area → more text capacity', () => {
    // image-top default: 60% image / 40% text (500 chars)
    // With 30% image → 70% text → 500 * (70/40) = 875
    const cap = getCapacityForSplit('image-top', 30);
    expect(cap).toBe(875);
  });

  test('larger image area → less text capacity', () => {
    // image-top: 70% image → 30% text → 500 * (30/40) = 375
    const cap = getCapacityForSplit('image-top', 70);
    expect(cap).toBe(375);
  });

  test('image-left adjusts based on width split', () => {
    // image-left default: 45% image / 55% text (600 chars)
    // With 30% image → 70% text → 600 * (70/55) ≈ 764
    const cap = getCapacityForSplit('image-left', 30);
    expect(cap).toBe(764);
  });

  test('text-only ignores split setting', () => {
    expect(getCapacityForSplit('text-only', 50)).toBe(1500);
  });

  test('fullscreen-overlay ignores split setting', () => {
    expect(getCapacityForSplit('fullscreen-overlay', 50)).toBe(200);
  });

  test('image-bottom works same as image-top', () => {
    const topCap = getCapacityForSplit('image-top', 40);
    const bottomCap = getCapacityForSplit('image-bottom', 40);
    expect(topCap).toBe(bottomCap);
  });
});
