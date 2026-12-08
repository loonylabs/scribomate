/**
 * formatBookLoreContext + formatBookLoreFromSkeleton — deterministic
 * drift guards for the shared full-context ("Maximalkontext") block formatter.
 *
 * These helpers turn AdventureContextBundle (build-time) and
 * AdventureSkeleton.bookLore (run-time) into the prompt-text block that
 * every adventure use case prepends. If any branch of the formatter
 * drops a field, a future Live-LLM-test would only catch it via Skeleton-
 * quality regression — these unit tests catch it instantly + for free.
 */

import { describe, it, expect } from 'vitest';
import {
  formatBookLoreContext,
  formatBookLoreFromSkeleton,
} from '@/lib/services/adventure/promptBlocks';
import type { AdventureContextBundle } from '@/lib/services/adventure/contextBundle';
import type { AdventureBookLore } from '@/shared/types/adventure.types';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

describe('formatBookLoreContext (build-time, from ContextBundle)', () => {
  function buildRichSource(): Parameters<typeof formatBookLoreContext>[0] {
    const characters: CharacterDetail[] = [
      {
        entityId: 'ent-marit',
        name: 'Marit',
        role: 'Hüterin der Wörter',
        species: 'Mensch',
        age: 'erwachsen',
        gender: 'female',
        isProtagonist: true,
        traits: ['bedacht', 'ordnungsliebend', 'schöpferisch'],
        speakingStyle: 'ruhig, präzise und überlegt',
        description: 'Die ruhige Hüterin der Wort-Sammlung',
      },
      {
        entityId: 'ent-sturm',
        name: 'Der Sturm',
        role: 'Besucher',
        species: 'Elementargeist',
        isProtagonist: false,
        traits: ['höflich', 'chaotisch'],
        speakingStyle: 'lebhaft und sprunghaft',
      },
    ];

    const concept: AdventureContextBundle['concept'] = {
      title: 'Marit und der Sturm',
      genre: { name: 'Magischer Realismus', description: 'für Erstleser' },
      setting: {
        name: 'Sterne-Atelier',
        atmosphere: 'kristallklar und still',
        description: 'Eine verwinkelte Dachkammer voller Wort-Gläser.',
        visualAesthetic: 'viktorianische Schreibstube + kosmischer Nebel',
      },
      plot: {
        premise: 'Marit trifft einen höflichen Sturm.',
        keyMoments: ['Marit poliert ein Wort-Glas', 'Sturm klopft', 'Sie finden Wagemut'],
      },
      sections: [
        { index: 1, title: 'Staub und Sterne', outline: 'Marit im Atelier' },
        { index: 2, title: 'Besuch', outline: 'Sturm tritt ein' },
      ],
      narrativeStyle: {
        tone: 'leise und bedacht',
        tense: 'Präteritum',
        perspective: 'Ich-Erzähler aus Marits Sicht',
        linguisticStyle: 'präzise und klar',
        sentenceComplexity: 'kurze klare Sätze',
      },
      writingGuidance: {
        avoidances: 'keine plumpe Action, kein Kitsch',
        descriptionDensity: 'atmosphärisch dicht in Schlüsselszenen',
      },
    };

    return {
      concept,
      sparkSeed: { childName: 'Marit', childAge: 8, derivedPitch: 'Marit besucht das Atelier' },
      characters,
      sectionContexts: [
        {
          id: 'sec-1',
          name: 'Staub und Sterne',
          sectionOrder: 1,
          extractedAt: '2026-05-13T18:00:00Z',
          sectionHash: 'a1b2',
          plotProgression: 'Marit poliert ein Wort-Glas, ein Klopfen ertönt.',
          startMood: 'peaceful',
          endMood: 'tense',
          characters: [
            {
              name: 'Marit',
              role: 'Hüterin',
              voiceSamples: ['Nur Perfektes ins Glas.'],
              speakingStyle: 'ruhig und präzise',
              actionInSection: 'poliert ein Glas',
            },
          ],
          locations: [],
          items: [],
          diceMomentSeeds: [],
          knowledgeFacts: [],
          themes: ['Ordnung'],
        },
        {
          id: 'sec-2',
          name: 'Besuch',
          sectionOrder: 2,
          extractedAt: '2026-05-13T18:00:00Z',
          sectionHash: 'c3d4',
          plotProgression: 'Sturm tritt ein, bittet höflich.',
          startMood: 'mysterious',
          endMood: 'tense',
          characters: [],
          locations: [],
          items: [],
          diceMomentSeeds: [],
          knowledgeFacts: [],
          themes: [],
        },
      ],
    };
  }

  it('emits all key headers + ende-marker for a rich source (DE)', () => {
    const out = formatBookLoreContext(buildRichSource(), 'de');
    expect(out).toContain('═══ BUCH-WELT (MAXIMALKONTEXT) ═══');
    expect(out).toContain('═══ ENDE BUCH-WELT ═══');
    expect(out).toContain('GENRE');
    expect(out).toContain('WELT / SETTING');
    expect(out).toContain('PLOT-OUTLINE');
    expect(out).toContain('SECTION-OUTLINES (Originalbuch)');
    expect(out).toContain('BUCH-INHALT (Adventure-Mining pro Abschnitt)');
    expect(out).toContain('ERZÄHLSTIL');
    expect(out).toContain('SCHREIB-RICHTLINIE');
    expect(out).toContain('BUCH-CHARAKTERE (volle Persona — RE-USE wenn passend!)');
    expect(out).toContain('PERSONALISIERUNG');
  });

  it('carries genre name + description into the GENRE block', () => {
    const out = formatBookLoreContext(buildRichSource(), 'de');
    expect(out).toContain('Magischer Realismus');
    expect(out).toContain('für Erstleser');
  });

  it('carries setting fields (name + atmosphere + description + visualAesthetic)', () => {
    const out = formatBookLoreContext(buildRichSource(), 'de');
    expect(out).toContain('Sterne-Atelier');
    expect(out).toContain('kristallklar und still');
    expect(out).toContain('verwinkelte Dachkammer');
    expect(out).toContain('viktorianische Schreibstube');
  });

  it('numbers and lists all plot keyMoments', () => {
    const out = formatBookLoreContext(buildRichSource(), 'de');
    expect(out).toContain('1. Marit poliert ein Wort-Glas');
    expect(out).toContain('2. Sturm klopft');
    expect(out).toContain('3. Sie finden Wagemut');
  });

  it('emits ALL persona fields per character (traits + speakingStyle)', () => {
    const out = formatBookLoreContext(buildRichSource(), 'de');
    // Marit
    expect(out).toContain('Marit');
    expect(out).toContain('[PROTAGONIST]');
    expect(out).toContain('bedacht, ordnungsliebend, schöpferisch');
    expect(out).toContain('ruhig, präzise und überlegt');
    // Sturm
    expect(out).toContain('Der Sturm');
    expect(out).toContain('höflich, chaotisch');
    expect(out).toContain('lebhaft und sprunghaft');
  });

  it('emits narrativeStyle.tone + perspective + linguisticStyle', () => {
    const out = formatBookLoreContext(buildRichSource(), 'de');
    expect(out).toContain('leise und bedacht');
    expect(out).toContain('Ich-Erzähler aus Marits Sicht');
    expect(out).toContain('präzise und klar');
  });

  it('emits writingGuidance.avoidances', () => {
    const out = formatBookLoreContext(buildRichSource(), 'de');
    expect(out).toContain('keine plumpe Action, kein Kitsch');
  });

  it('emits section-context blocks with section labels and plot', () => {
    const out = formatBookLoreContext(buildRichSource(), 'de');
    expect(out).toContain('Staub und Sterne');
    expect(out).toContain('Besuch');
    expect(out).toContain('Marit poliert ein Wort-Glas');
    expect(out).toContain('Sturm tritt ein, bittet höflich.');
    // voice samples come through verbatim
    expect(out).toContain('Nur Perfektes ins Glas.');
  });

  it('emits sparkSeed personalization (childName + childAge + derivedPitch)', () => {
    const out = formatBookLoreContext(buildRichSource(), 'de');
    expect(out).toContain('Kindname: Marit');
    expect(out).toContain('Kindalter: 8');
    expect(out).toContain('Marit besucht das Atelier');
  });

  it('returns empty string for an empty bundle (no concept, no chars, no sections)', () => {
    const out = formatBookLoreContext(
      { concept: undefined, sparkSeed: undefined, characters: [] },
      'de',
    );
    expect(out).toBe('');
  });

  it('emits English headers for locale=en', () => {
    const out = formatBookLoreContext(buildRichSource(), 'en');
    expect(out).toContain('═══ BOOK WORLD (MAX CONTEXT) ═══');
    expect(out).toContain('WORLD / SETTING');
    expect(out).toContain('PLOT OUTLINE');
    expect(out).toContain('NARRATIVE STYLE');
    expect(out).toContain('BOOK CHARACTERS (full persona — RE-USE when applicable!)');
  });

  // Regression — the talking-object pipeline misclassified "Der Pfeifer"
  // (a talking-kettle NPC) as an item in 4/5 section contexts. The build-
  // actions LLM then duplicated it into items[] with purpose='critical',
  // colliding with the npcs[pfeifer] entry and triggering the "Du hast
  // Der Pfeifer nicht dabei" ("you don't have the whistler with you")
  // gate-block at runtime.
  it('strips items whose name matches a known character (build-time)', () => {
    const source = buildRichSource();
    source.sectionContexts = [
      {
        id: 'sec-1',
        sectionOrder: 0,
        name: 'Eine Probe',
        extractedAt: '2026-05-13T20:00:00.000Z',
        sectionHash: 'fnv-test',
        plotProgression: 'Marit arbeitet im Atelier.',
        innerMotivation: 'Sie sucht Ruhe.',
        startMood: 'peaceful',
        endMood: 'peaceful',
        characters: [],
        locations: [],
        items: [
          // Legit item — keep
          { name: 'Wort-Glas', description: 'Ein kristallklares Glas.', purpose: 'Sammeln' },
          // Phantom item — duplicates the "Der Sturm" NPC, must be stripped
          { name: 'Der Sturm', description: 'Ein höflicher Elementargeist.', purpose: 'Begleiter' },
          // Phantom with parenthetical hint — must also be stripped
          { name: 'Marit (Hüterin)', description: 'Die Hüterin.', purpose: 'Marker' },
        ],
        diceMomentSeeds: [],
        knowledgeFacts: [],
        themes: [],
      },
    ];

    const out = formatBookLoreContext(source, 'de');

    // Kept the real item
    expect(out).toContain('Wort-Glas');
    // Stripped the phantom items — characters now appear ONLY in the BOOK-CHARAKTERE (book characters) block
    // The items[] line for the section block must not list them
    const sectionItemsLine = out.split('Items:\n').slice(1).join('Items:\n');
    expect(sectionItemsLine).not.toContain('- Der Sturm:');
    expect(sectionItemsLine).not.toContain('- Marit (Hüterin):');
  });
});

describe('formatBookLoreFromSkeleton (run-time, for play-turn)', () => {
  function buildSkeletonLore(): AdventureBookLore {
    return {
      genre: { name: 'Magischer Realismus', description: 'für Erstleser' },
      setting: {
        name: 'Sterne-Atelier',
        atmosphere: 'kristallklar und still',
        description: 'Eine Dachkammer voller Wort-Gläser.',
      },
      narrativeStyle: {
        tone: 'leise und bedacht',
        perspective: 'Ich-Erzähler aus Marits Sicht',
        linguisticStyle: 'präzise und klar',
      },
      writingGuidance: { avoidances: 'kein Kitsch' },
      themes: ['Ordnung', 'Wagemut', 'Freundschaft'],
      characters: [
        {
          id: 'ent-marit',
          name: { de: 'Marit' },
          role: { de: 'Hüterin der Wörter' },
          species: 'Mensch',
          isProtagonist: true,
          traits: ['bedacht', 'ordnungsliebend'],
          speakingStyle: { de: 'ruhig, präzise und überlegt' },
        },
      ],
      sectionContexts: [
        {
          id: 'sec-1',
          name: 'Staub und Sterne',
          sectionOrder: 1,
          extractedAt: '2026-05-13T18:00:00Z',
          sectionHash: 'a1b2',
          plotProgression: 'Marit poliert ein Wort-Glas.',
          startMood: 'peaceful',
          endMood: 'peaceful',
          characters: [],
          locations: [],
          items: [],
          diceMomentSeeds: [],
          knowledgeFacts: [],
          themes: [],
        },
      ],
      narrativeFraming: 'side-quest',
    };
  }

  it('emits all key skeleton-time sections', () => {
    const out = formatBookLoreFromSkeleton(buildSkeletonLore(), 'de');
    expect(out).toContain('═══ BUCH-WELT (Runtime) ═══');
    expect(out).toContain('═══ ENDE BUCH-WELT ═══');
    expect(out).toContain('GENRE');
    expect(out).toContain('SETTING');
    expect(out).toContain('ERZÄHLSTIL');
    expect(out).toContain('SCHREIB-RICHTLINIE');
    expect(out).toContain('THEMEN');
    expect(out).toContain('BUCH-CHARAKTERE');
    expect(out).toContain('BUCH-INHALT (Adventure-Mining pro Abschnitt)');
    expect(out).toContain('PLOT-VERHÄLTNIS');
  });

  it('carries character traits + speakingStyle (LocaleString)', () => {
    const out = formatBookLoreFromSkeleton(buildSkeletonLore(), 'de');
    expect(out).toContain('Marit');
    expect(out).toContain('[PROTAGONIST]');
    expect(out).toContain('bedacht, ordnungsliebend');
    expect(out).toContain('ruhig, präzise und überlegt');
  });

  it('emits sectionContexts as mining blocks with section labels', () => {
    const out = formatBookLoreFromSkeleton(buildSkeletonLore(), 'de');
    expect(out).toContain('Staub und Sterne');
    expect(out).toContain('Marit poliert ein Wort-Glas.');
  });

  it('emits narrativeFraming with the framing-aware hint', () => {
    const out = formatBookLoreFromSkeleton(buildSkeletonLore(), 'de');
    expect(out).toContain('side-quest');
    expect(out).toContain('Lücke in der Buch-Handlung');
  });

  it('returns empty string when bookLore is undefined', () => {
    expect(formatBookLoreFromSkeleton(undefined, 'de')).toBe('');
  });

  it('handles minimal bookLore (only themes + characters + compressedSections)', () => {
    const minimal: AdventureBookLore = {
      themes: ['Mut'],
      characters: [],
      sectionContexts: [],
    };
    const out = formatBookLoreFromSkeleton(minimal, 'de');
    expect(out).toContain('═══ BUCH-WELT (Runtime) ═══');
    expect(out).toContain('THEMEN');
    expect(out).toContain('Mut');
  });
});
