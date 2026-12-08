/**
 * Tests for EPUB Page Derivation
 *
 * Tests the pure function that derives EpubPage[] from FlowEditorState.
 *
 * @since EPUB Flow Editor v2.0
 */

import { describe, test, expect } from 'vitest';
import {
  deriveEpubPages,
  splitSectionIntoSegments,
  computeContentHash,
} from '@/lib/services/epub/epubDerivation';
import type {
  FlowEditorState,
  FlowEditorSectionState,
  EpubPageBreak,
} from '@/shared/types/tti.layout.types';

// ─── Test Helpers ────────────────────────────────────────

function createSection(id: string, name: string, content: string) {
  return { id, name, rewrite: { content } };
}

function getContent(section: { rewrite?: { content?: string } | null }) {
  return section.rewrite?.content ?? '';
}

function createFlowState(
  sections: Record<string, FlowEditorSectionState>
): FlowEditorState {
  return { sections, version: 1 };
}

function createSectionState(
  sectionId: string,
  breaks: EpubPageBreak[] = [],
  configs: Record<number, { template: 'text-only' | 'image-top' }> = {}
): FlowEditorSectionState {
  return {
    sectionId,
    pageBreaks: breaks,
    pageConfigs: configs.hasOwnProperty(0)
      ? configs
      : { 0: { template: 'text-only' }, ...configs },
  };
}

// ─── deriveEpubPages Tests ────────────────────────────────

describe('deriveEpubPages', () => {
  test('single section with no breaks → one page', () => {
    const sections = [createSection('s1', 'Chapter 1', 'Hello world.')];
    const flowState = createFlowState({
      s1: createSectionState('s1'),
    });

    const pages = deriveEpubPages(flowState, sections, getContent);

    expect(pages).toHaveLength(1);
    expect(pages[0].text).toBe('Hello world.');
    expect(pages[0].title).toBe('Chapter 1');
    expect(pages[0].sectionId).toBe('s1');
    expect(pages[0].template).toBe('text-only');
    expect(pages[0].pageNumber).toBe(1);
  });

  test('single section with one break → two pages', () => {
    const sections = [
      createSection('s1', 'Chapter 1', 'Paragraph one.\n\nParagraph two.\n\nParagraph three.'),
    ];
    const flowState = createFlowState({
      s1: createSectionState('s1', [
        { id: 'b1', paragraphIndex: 0 },
      ], {
        0: { template: 'text-only' },
        1: { template: 'text-only' },
      }),
    });

    const pages = deriveEpubPages(flowState, sections, getContent);

    expect(pages).toHaveLength(2);
    expect(pages[0].text).toBe('Paragraph one.');
    expect(pages[0].title).toBe('Chapter 1');
    expect(pages[0].pageNumber).toBe(1);
    expect(pages[1].text).toContain('Paragraph two.');
    expect(pages[1].text).toContain('Paragraph three.');
    expect(pages[1].title).toBeUndefined();
    expect(pages[1].pageNumber).toBe(2);
  });

  test('multiple sections → sequential page numbers', () => {
    const sections = [
      createSection('s1', 'Chapter 1', 'First chapter text.'),
      createSection('s2', 'Chapter 2', 'Second chapter text.'),
    ];
    const flowState = createFlowState({
      s1: createSectionState('s1'),
      s2: createSectionState('s2'),
    });

    const pages = deriveEpubPages(flowState, sections, getContent);

    expect(pages).toHaveLength(2);
    expect(pages[0].pageNumber).toBe(1);
    expect(pages[0].title).toBe('Chapter 1');
    expect(pages[1].pageNumber).toBe(2);
    expect(pages[1].title).toBe('Chapter 2');
  });

  test('section with image config → page has image data', () => {
    const sections = [createSection('s1', 'Ch1', 'Some text.')];
    const flowState = createFlowState({
      s1: {
        sectionId: 's1',
        pageBreaks: [],
        pageConfigs: {
          0: {
            template: 'image-top',
            momentId: 'm1',
            imageUrl: 'https://example.com/img.jpg',
            imageStoragePath: 'images/m1.jpg',
            imageAspectRatio: '16:9',
          },
        },
      },
    });

    const pages = deriveEpubPages(flowState, sections, getContent);

    expect(pages).toHaveLength(1);
    expect(pages[0].template).toBe('image-top');
    expect(pages[0].momentId).toBe('m1');
    expect(pages[0].imageUrl).toBe('https://example.com/img.jpg');
    expect(pages[0].imageStoragePath).toBe('images/m1.jpg');
    expect(pages[0].imageAspectRatio).toBe('16:9');
  });

  test('skips sections without flow state', () => {
    const sections = [
      createSection('s1', 'Chapter 1', 'Text.'),
      createSection('s2', 'Chapter 2', 'More text.'),
    ];
    const flowState = createFlowState({
      s1: createSectionState('s1'),
      // s2 intentionally missing
    });

    const pages = deriveEpubPages(flowState, sections, getContent);

    expect(pages).toHaveLength(1);
    expect(pages[0].sectionId).toBe('s1');
  });

  test('skips sections with empty content', () => {
    const sections = [createSection('s1', 'Empty', '   ')];
    const flowState = createFlowState({
      s1: createSectionState('s1'),
    });

    const pages = deriveEpubPages(flowState, sections, getContent);

    expect(pages).toHaveLength(0);
  });

  test('page IDs are deterministic', () => {
    const sections = [createSection('s1', 'Ch1', 'Text.\n\nMore.')];
    const flowState = createFlowState({
      s1: createSectionState('s1', [{ id: 'b1', paragraphIndex: 0 }], {
        0: { template: 'text-only' },
        1: { template: 'text-only' },
      }),
    });

    const pages1 = deriveEpubPages(flowState, sections, getContent);
    const pages2 = deriveEpubPages(flowState, sections, getContent);

    expect(pages1.map((p) => p.id)).toEqual(pages2.map((p) => p.id));
    expect(pages1[0].id).toBe('s1-flow-p0');
    expect(pages1[1].id).toBe('s1-flow-p1');
  });

  test('passes through image customization fields from config', () => {
    const sections = [createSection('s1', 'Ch1', 'Some text.')];
    const flowState = createFlowState({
      s1: {
        sectionId: 's1',
        pageBreaks: [],
        pageConfigs: {
          0: {
            template: 'image-top',
            momentId: 'm1',
            imageUrl: 'https://example.com/img.jpg',
            imageStoragePath: 'images/m1.jpg',
            imageSplitPercent: 40,
            focalPoint: { x: 25, y: 75 },
            imageZoom: 150,
          },
        },
      },
    });

    const pages = deriveEpubPages(flowState, sections, getContent);

    expect(pages).toHaveLength(1);
    expect(pages[0].imageSplitPercent).toBe(40);
    expect(pages[0].focalPoint).toEqual({ x: 25, y: 75 });
    expect(pages[0].imageZoom).toBe(150);
  });

  test('image customization fields are undefined when not set in config', () => {
    const sections = [createSection('s1', 'Ch1', 'Some text.')];
    const flowState = createFlowState({
      s1: createSectionState('s1'),
    });

    const pages = deriveEpubPages(flowState, sections, getContent);

    expect(pages).toHaveLength(1);
    expect(pages[0].imageSplitPercent).toBeUndefined();
    expect(pages[0].focalPoint).toBeUndefined();
    expect(pages[0].imageZoom).toBeUndefined();
  });

  test('uses default template when config missing', () => {
    const sections = [createSection('s1', 'Ch1', 'Para1.\n\nPara2.')];
    const flowState = createFlowState({
      s1: {
        sectionId: 's1',
        pageBreaks: [{ id: 'b1', paragraphIndex: 0 }],
        pageConfigs: {}, // No configs at all
      },
    });

    const pages = deriveEpubPages(flowState, sections, getContent);

    expect(pages).toHaveLength(2);
    expect(pages[0].template).toBe('text-only');
    expect(pages[1].template).toBe('text-only');
  });
});

// ─── splitSectionIntoSegments Tests ───────────────────────

describe('splitSectionIntoSegments', () => {
  test('no breaks → single segment with all text', () => {
    const segments = splitSectionIntoSegments(
      'First paragraph.\n\nSecond paragraph.',
      createSectionState('s1'),
      's1',
      'Section'
    );

    expect(segments).toHaveLength(1);
    expect(segments[0].text).toContain('First paragraph.');
    expect(segments[0].text).toContain('Second paragraph.');
    expect(segments[0].isFirstInSection).toBe(true);
  });

  test('break after paragraph 0 → two segments', () => {
    const segments = splitSectionIntoSegments(
      'First.\n\nSecond.\n\nThird.',
      {
        sectionId: 's1',
        pageBreaks: [{ id: 'b1', paragraphIndex: 0 }],
        pageConfigs: {},
      },
      's1',
      'Section'
    );

    expect(segments).toHaveLength(2);
    expect(segments[0].text).toBe('First.');
    expect(segments[0].isFirstInSection).toBe(true);
    expect(segments[1].text).toContain('Second.');
    expect(segments[1].text).toContain('Third.');
    expect(segments[1].isFirstInSection).toBe(false);
  });

  test('sentence-level break splits within paragraph', () => {
    const segments = splitSectionIntoSegments(
      'Sentence one. Sentence two. Sentence three.',
      {
        sectionId: 's1',
        pageBreaks: [{ id: 'b1', paragraphIndex: 0, sentenceIndex: 0 }],
        pageConfigs: {},
      },
      's1',
      'Section'
    );

    expect(segments).toHaveLength(2);
    expect(segments[0].text).toBe('Sentence one.');
    expect(segments[1].text).toContain('Sentence two.');
    expect(segments[1].text).toContain('Sentence three.');
  });

  test('multiple breaks produce correct segments', () => {
    const segments = splitSectionIntoSegments(
      'P1.\n\nP2.\n\nP3.\n\nP4.',
      {
        sectionId: 's1',
        pageBreaks: [
          { id: 'b1', paragraphIndex: 0 },
          { id: 'b2', paragraphIndex: 2 },
        ],
        pageConfigs: {},
      },
      's1',
      'Section'
    );

    expect(segments).toHaveLength(3);
    expect(segments[0].text).toBe('P1.');
    expect(segments[1].text).toContain('P2.');
    expect(segments[1].text).toContain('P3.');
    expect(segments[2].text).toBe('P4.');
  });

  test('out-of-bounds breaks are filtered', () => {
    const segments = splitSectionIntoSegments(
      'Only one paragraph.',
      {
        sectionId: 's1',
        pageBreaks: [{ id: 'b1', paragraphIndex: 5 }],
        pageConfigs: {},
      },
      's1',
      'Section'
    );

    expect(segments).toHaveLength(1);
    expect(segments[0].text).toBe('Only one paragraph.');
  });

  test('empty content → no segments', () => {
    const segments = splitSectionIntoSegments(
      '   ',
      createSectionState('s1'),
      's1',
      'Section'
    );

    expect(segments).toHaveLength(0);
  });

  test('negative paragraph index is filtered', () => {
    const segments = splitSectionIntoSegments(
      'Some text.',
      {
        sectionId: 's1',
        pageBreaks: [{ id: 'b1', paragraphIndex: -1 }],
        pageConfigs: {},
      },
      's1',
      'Section'
    );

    expect(segments).toHaveLength(1);
  });
});

// ─── computeContentHash Tests ────────────────────────────

describe('computeContentHash', () => {
  test('same input produces same hash', () => {
    const h1 = computeContentHash('Hello world');
    const h2 = computeContentHash('Hello world');
    expect(h1).toBe(h2);
  });

  test('different input produces different hash', () => {
    const h1 = computeContentHash('Hello world');
    const h2 = computeContentHash('Hello World');
    expect(h1).not.toBe(h2);
  });

  test('hash starts with djb2 prefix', () => {
    const hash = computeContentHash('test');
    expect(hash).toMatch(/^djb2:/);
  });
});
