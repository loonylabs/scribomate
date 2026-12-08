/**
 * Tests for the shared moment-discovery domain helper.
 *
 * Both the `discover-section-moment` API route and the Lite Pipeline
 * orchestrator call `buildDiscoveredMoment` + `persistDiscoveredMoment`. This
 * suite is the regression guard against the original lite-pipeline drift
 * (missing cameraPerspective / sceneElements / anchorContext / aspectRatio,
 * lost refMoments) and against any future divergence between the two callers.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  buildDiscoveredMoment,
  persistDiscoveredMoment,
} from '@/lib/services/illustration/sectionMomentDomain';
import type { DiscoverSectionMomentUseCaseResult } from '@/usecases/ai-usecases/illustration/DiscoverSectionMomentUseCase';
import type { SectionMoment } from '@/shared/types/tti.moment.types';

// ---------------------------------------------------------------------------
// buildDiscoveredMoment — pure transform
// ---------------------------------------------------------------------------

const baseRaw = (overrides: Partial<NonNullable<DiscoverSectionMomentUseCaseResult['moment']>> = {}) =>
  ({
    moment: {
      title: 'Romy findet den Schlüssel',
      description: 'Romy hebt einen rostigen Schlüssel vom Boden auf.',
      visualElements: ['rusty key', 'wooden floor'],
      mood: 'curious',
      characterIds: ['overlay-uuid-romy'],
      ...overrides,
    },
    model: 'gemini-3-flash-preview',
    inputTokens: 0,
    outputTokens: 0,
    generatedContent: '',
    usedPrompt: '',
  }) satisfies DiscoverSectionMomentUseCaseResult;

describe('buildDiscoveredMoment — preserves all metadata fields', () => {
  it('passes through cameraPerspective', () => {
    const { moment } = buildDiscoveredMoment(baseRaw({ cameraPerspective: 'close-up on hands' }));
    expect(moment?.cameraPerspective).toBe('close-up on hands');
  });

  it('passes through sceneElements', () => {
    const sceneElements = [
      { name: 'old key', visualDescription: 'iron, rust patina', category: 'object' as const },
    ];
    const { moment } = buildDiscoveredMoment(baseRaw({ sceneElements }));
    expect(moment?.sceneElements).toEqual(sceneElements);
  });

  it('passes through anchorContext', () => {
    const anchorContext = {
      start: { keywords: ['romy', 'key'], approximateSentence: 'Romy bückte sich zum Boden.' },
      end: { keywords: ['rust', 'cold'], approximateSentence: 'Der Schlüssel war eiskalt.' },
    };
    const { moment } = buildDiscoveredMoment(baseRaw({ anchorContext }));
    expect(moment?.anchorContext).toEqual(anchorContext);
  });
});

describe('buildDiscoveredMoment — sceneLocation normalization', () => {
  it('extracts the SceneLocation as a separate return value', () => {
    const sceneLocation = {
      id: 'attic',
      name: 'Dusty Attic',
      description: 'A dim attic with sloped beams.',
    };
    const { moment, location } = buildDiscoveredMoment(baseRaw({ sceneLocation }));
    expect(moment?.sceneLocationId).toBe('attic');
    expect(location).toEqual(sceneLocation);
  });

  it('omits sceneLocationId when no location was discovered', () => {
    const { moment, location } = buildDiscoveredMoment(baseRaw());
    expect(moment?.sceneLocationId).toBeUndefined();
    expect(location).toBeUndefined();
  });

  it('drops a malformed SceneLocation that has no id', () => {
    const { moment, location } = buildDiscoveredMoment(
      baseRaw({ sceneLocation: { id: '', name: 'X', description: 'Y' } }),
    );
    expect(moment?.sceneLocationId).toBeUndefined();
    expect(location).toBeUndefined();
  });
});

describe('buildDiscoveredMoment — defaults & invariants', () => {
  it('stamps a fresh UUID on each call', () => {
    const { moment: a } = buildDiscoveredMoment(baseRaw());
    const { moment: b } = buildDiscoveredMoment(baseRaw());
    expect(a?.id).toBeTruthy();
    expect(b?.id).toBeTruthy();
    expect(a?.id).not.toBe(b?.id);
  });

  it('marks source as ai', () => {
    const { moment } = buildDiscoveredMoment(baseRaw());
    expect(moment?.source).toBe('ai');
  });

  it('defaults aspectRatio to 16:9', () => {
    const { moment } = buildDiscoveredMoment(baseRaw());
    expect(moment?.aspectRatio).toBe('16:9');
  });

  it('returns { moment: null } when the use-case parse failed', () => {
    const result = buildDiscoveredMoment({
      moment: null,
      model: 'gemini-3-flash-preview',
      inputTokens: 0,
      outputTokens: 0,
      generatedContent: '',
      usedPrompt: '',
    });
    expect(result.moment).toBeNull();
    expect(result.location).toBeUndefined();
  });
});

describe('buildDiscoveredMoment — refMoments resolution', () => {
  const previousSections = [
    {
      sectionId: 'sec-prev',
      sectionIndex: 0,
      title: 'Section 1',
      moments: [
        { id: 'mom-prev-1', title: 'Awakening', description: '...' },
      ],
    },
  ];

  it('resolves rawRefMoments when previousSections context is supplied', () => {
    const { moment } = buildDiscoveredMoment(
      baseRaw({
        rawRefMoments: [{ sectionIndex: 0, momentIndex: 0, reason: 'same location' }],
      }),
      { previousSections },
    );
    expect(moment?.refMoments).toEqual([
      { momentId: 'mom-prev-1', sectionId: 'sec-prev', reason: 'same location' },
    ]);
  });

  it('drops refMoments when no previousSections context is supplied (Lite pipeline path)', () => {
    const { moment } = buildDiscoveredMoment(
      baseRaw({
        rawRefMoments: [{ sectionIndex: 0, momentIndex: 0, reason: 'same location' }],
      }),
    );
    expect(moment?.refMoments).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// persistDiscoveredMoment — read-merge-write
// ---------------------------------------------------------------------------

interface BookRow {
  book_data: Record<string, unknown>;
}

function makeSupabaseMock(initial: BookRow) {
  let stored: BookRow = JSON.parse(JSON.stringify(initial));
  let lastUpdate: Record<string, unknown> | null = null;

  const single = vi.fn().mockResolvedValue({ data: stored, error: null });
  const eqSelect = vi.fn().mockReturnValue({ single });
  const select = vi.fn().mockReturnValue({ eq: eqSelect });

  const eqUpdate = vi.fn().mockImplementation(async () => {
    if (lastUpdate) stored = { ...stored, ...(lastUpdate as { book_data: Record<string, unknown> }) };
    return { error: null };
  });
  const update = vi.fn().mockImplementation((payload: Record<string, unknown>) => {
    lastUpdate = payload;
    return { eq: eqUpdate };
  });

  const from = vi.fn().mockReturnValue({ select, update });

  return {
    client: { from } as unknown as Parameters<typeof persistDiscoveredMoment>[0],
    getStored: () => stored,
  };
}

const sampleMoment: SectionMoment = {
  id: 'mom-new',
  title: 'New moment',
  description: 'A new visual beat.',
  source: 'ai',
  visualElements: ['x'],
  mood: 'tense',
  characterIds: ['c1'],
  cameraPerspective: 'wide-angle shot',
  aspectRatio: '16:9',
};

describe('persistDiscoveredMoment', () => {
  it('appends the moment to the section, leaving other sections untouched', async () => {
    const mock = makeSupabaseMock({
      book_data: {
        illustration: {
          sections: {
            'sec-other': { moments: [{ id: 'mom-other', title: 'Other' }] },
            'sec-target': { moments: [{ id: 'mom-existing', title: 'Existing' }] },
          },
        },
      },
    });

    await persistDiscoveredMoment(mock.client, {
      bookId: 'book-1',
      sectionId: 'sec-target',
      moment: sampleMoment,
    });

    const illustration = mock.getStored().book_data.illustration as Record<string, unknown>;
    const sections = illustration.sections as Record<string, { moments: SectionMoment[] }>;
    expect(sections['sec-other'].moments.map((m) => m.id)).toEqual(['mom-other']);
    expect(sections['sec-target'].moments.map((m) => m.id)).toEqual(['mom-existing', 'mom-new']);
  });

  it('merges a discovered location into book_data.illustration.locations without dropping existing entries', async () => {
    const mock = makeSupabaseMock({
      book_data: {
        illustration: {
          sections: {},
          locations: {
            'forest-clearing': { id: 'forest-clearing', name: 'Forest Clearing', description: '...' },
          },
        },
      },
    });

    await persistDiscoveredMoment(mock.client, {
      bookId: 'book-1',
      sectionId: 'sec-1',
      moment: sampleMoment,
      location: { id: 'attic', name: 'Dusty Attic', description: 'A dim attic.' },
    });

    const illustration = mock.getStored().book_data.illustration as Record<string, unknown>;
    const locations = illustration.locations as Record<string, { name: string }>;
    expect(Object.keys(locations).sort()).toEqual(['attic', 'forest-clearing']);
    expect(locations['attic'].name).toBe('Dusty Attic');
  });

  it('initialises illustration / sections when book_data is empty', async () => {
    const mock = makeSupabaseMock({ book_data: {} });

    await persistDiscoveredMoment(mock.client, {
      bookId: 'book-1',
      sectionId: 'sec-1',
      moment: sampleMoment,
    });

    const illustration = mock.getStored().book_data.illustration as Record<string, unknown>;
    const sections = illustration.sections as Record<string, { moments: SectionMoment[] }>;
    expect(sections['sec-1'].moments).toEqual([sampleMoment]);
  });
});
