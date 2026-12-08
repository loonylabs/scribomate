/**
 * Drift-guard for story-section prompt numbering.
 *
 * Regression: section 4 of a 5-section book rendered the upcoming-chapters
 * block as "Kapitel 6: Tee für den ganzen Eismarkt" — off by one. Root cause:
 * the builders used `s.index + 1` to compute the display number, but
 * `s.index` is unreliable in legacy concept data (LLM occasionally writes
 * it 1-based). Array position is now the canonical source.
 */
import { describe, it, expect } from 'vitest';
import { buildSectionUserMessage as buildDe } from '@/lib/ai/prompts/de/whiteboard/generate-story-section.prompts';
import { buildSectionUserMessage as buildEn } from '@/lib/ai/prompts/en/whiteboard/generate-story-section.prompts';
import type {
  WhiteboardStoryConcept,
  GeneratedWhiteboardSection,
} from '@/shared/types/whiteboard-story.types';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

const SECTIONS = [
  { index: 1, title: 'Der Kessel auf dem Hausboot', outline: 'Malu weckt den Pfeifer.' },
  { index: 2, title: 'Kein Holz im Dorf', outline: 'Knauserich hortet das Holz.' },
  { index: 3, title: 'Spuren zur Schilfinsel', outline: 'Das Holzlager wird entdeckt.' },
  { index: 4, title: 'Der Schlitten im Eis', outline: 'Malu wirft das Seil.' },
  { index: 5, title: 'Tee für den ganzen Eismarkt', outline: 'Malu schenkt Tee aus.' },
];

function makeConcept(overrides: Partial<WhiteboardStoryConcept> = {}): WhiteboardStoryConcept {
  return {
    title: 'Malu und der Tee für den Eismarkt',
    genre: { name: 'Winterabenteuer', description: 'mit Humor' },
    setting: { name: 'Das Hausboot', atmosphere: 'frostig', description: 'Hausboot im Eis.' },
    plot: { premise: 'Malu teilt ihren Tee.', keyMoments: ['Teestand'] },
    narrativeStyle: {
      tone: 'munter',
      tense: 'Präteritum',
      perspective: 'personal',
      linguisticStyle: 'bildhaft',
      sentenceComplexity: 'abwechslungsreich',
      temporalStructure: 'chronologisch',
      narrativeTechnique: 'linear',
    },
    writingGuidance: { avoidances: 'kein Kitsch', descriptionDensity: 'atmosphärisch' },
    sections: SECTIONS,
    ...overrides,
  } as WhiteboardStoryConcept;
}

const characters: CharacterDetail[] = [
  {
    entityId: 'ent-malu',
    name: 'Malu',
    role: 'Protagonist',
    isProtagonist: true,
    traits: ['vorlaut'],
    speakingStyle: 'schnell',
    description: 'Mädchen.',
  },
];

const previousSections: GeneratedWhiteboardSection[] = [
  { index: 1, title: 'Der Kessel auf dem Hausboot', content: 'Inhalt 1.', wordCount: 200 },
  { index: 2, title: 'Kein Holz im Dorf', content: 'Inhalt 2.', wordCount: 220 },
  { index: 3, title: 'Spuren zur Schilfinsel', content: 'Inhalt 3.', wordCount: 240 },
];

describe('story-section prompt — chapter numbering (DE)', () => {
  it('renders the current chapter with 1-based display number (sectionIndex + 1)', () => {
    const prompt = buildDe({
      concept: makeConcept(),
      characters,
      sectionIndex: 3, // 0-based → display 4
      sectionTitle: 'Der Schlitten im Eis',
      sectionOutline: 'Outline 4.',
      totalSections: 5,
      previousSections,
      targetWordCount: 350,
      bookType: 'Kinderbuch',
      targetAgeGroup: '6-8',
    });
    expect(prompt).toContain('**Kapitel:** 4 von 5');
  });

  it('renders upcoming chapters with array-position numbering (regression: not "Kapitel 6" for the 5th)', () => {
    const concept = makeConcept(); // sections.index is 1-based here
    const prompt = buildDe({
      concept,
      characters,
      sectionIndex: 3, // current = chapter 4, upcoming should be chapter 5
      sectionTitle: 'Der Schlitten im Eis',
      sectionOutline: 'Outline 4.',
      totalSections: 5,
      previousSections,
      targetWordCount: 350,
      bookType: 'Kinderbuch',
      targetAgeGroup: '6-8',
    });
    expect(prompt).toContain('## Kommende Kapitel');
    expect(prompt).toContain('**Kapitel 5: Tee für den ganzen Eismarkt**');
    expect(prompt).not.toContain('**Kapitel 6:'); // the bug — must never appear
  });

  it('renders previous chapters with array-position numbering', () => {
    const prompt = buildDe({
      concept: makeConcept(),
      characters,
      sectionIndex: 3,
      sectionTitle: 'Der Schlitten im Eis',
      sectionOutline: 'Outline 4.',
      totalSections: 5,
      previousSections, // 3 sections, should be labelled 1/2/3
      targetWordCount: 350,
      bookType: 'Kinderbuch',
      targetAgeGroup: '6-8',
    });
    expect(prompt).toContain('**Kapitel 1: Der Kessel auf dem Hausboot**');
    expect(prompt).toContain('**Kapitel 2: Kein Holz im Dorf**');
    expect(prompt).toContain('**Kapitel 3: Spuren zur Schilfinsel**');
    expect(prompt).not.toContain('**Kapitel 4:'); // current chapter is not in previous
  });

  it('handles 0-based section.index gracefully (no off-by-one in either direction)', () => {
    const concept = makeConcept({
      sections: SECTIONS.map((s, i) => ({ ...s, index: i })), // 0-based
    });
    const prompt = buildDe({
      concept,
      characters,
      sectionIndex: 3,
      sectionTitle: 'Der Schlitten im Eis',
      sectionOutline: 'Outline 4.',
      totalSections: 5,
      previousSections,
      targetWordCount: 350,
      bookType: 'Kinderbuch',
      targetAgeGroup: '6-8',
    });
    // Same upcoming chapter (5), regardless of index basis
    expect(prompt).toContain('**Kapitel 5: Tee für den ganzen Eismarkt**');
  });
});

describe('story-section prompt — chapter numbering (EN)', () => {
  it('renders upcoming chapters with array-position numbering', () => {
    const prompt = buildEn({
      concept: makeConcept(),
      characters,
      sectionIndex: 3,
      sectionTitle: 'Light against Shadow',
      sectionOutline: 'Outline 4.',
      totalSections: 5,
      previousSections,
      targetWordCount: 350,
      bookType: 'Children Book',
      targetAgeGroup: '6-8',
    });
    expect(prompt).toContain('**Chapter 5: Tee für den ganzen Eismarkt**');
    expect(prompt).not.toContain('**Chapter 6:');
  });

  it('renders previous chapters with array-position numbering', () => {
    const prompt = buildEn({
      concept: makeConcept(),
      characters,
      sectionIndex: 3,
      sectionTitle: 'Light against Shadow',
      sectionOutline: 'Outline 4.',
      totalSections: 5,
      previousSections,
      targetWordCount: 350,
      bookType: 'Children Book',
      targetAgeGroup: '6-8',
    });
    expect(prompt).toContain('**Chapter 1: Der Kessel auf dem Hausboot**');
    expect(prompt).toContain('**Chapter 2: Kein Holz im Dorf**');
    expect(prompt).toContain('**Chapter 3: Spuren zur Schilfinsel**');
  });
});
