import { describe, it, expect } from 'vitest';
import {
  buildBuilderSeed,
  buildTonightSeed,
  buildWichtigBlock,
  buildErzaehlAuftragBlock,
  buildKernSetupBlock,
  buildHeroBlock,
  buildSettingBlock,
  buildConflictBlock,
  buildObjectBlock,
  buildVirtueBlock,
  buildLoreSchimmerBlock,
} from '@/lib/services/miraCards/buildSeed';
import type { MiraSeed, Pitch } from '@/lib/api/schemas/miraCards.schemas';
import pitchesData from '@/lib/data/mira-cards/pitches.json';

const ALL_PITCHES = (pitchesData as { pitches: Pitch[] }).pitches;
const PITCH_BORIAN = ALL_PITCHES.find((p) => p.id === 'lina-dragon-laugh')!;

function makeTonightSeed(overrides: Partial<MiraSeed> = {}): MiraSeed {
  return {
    mode: 'tonight',
    childName: 'Marit',
    childAge: 5,
    bookLanguage: 'de',
    tonight: { pitchId: PITCH_BORIAN.id },
    ...overrides,
  } as MiraSeed;
}

function makeBuilderSeed(overrides: Partial<MiraSeed> = {}): MiraSeed {
  return {
    mode: 'builder',
    childName: 'Marit',
    childAge: 5,
    bookLanguage: 'de',
    builder: {
      heroId: 'hero-dragon-borian',
      settingId: 'setting-echo-wood',
      conflictId: 'conflict-lost-laugh',
    },
    ...overrides,
  } as MiraSeed;
}

describe('Mira Cards — buildSeed (Tonight)', () => {
  it('emits the core blocks for a minimal Tonight seed (DE)', () => {
    const text = buildTonightSeed({
      seed: makeTonightSeed(),
      pitch: PITCH_BORIAN,
      injectedCardId: null,
    });
    expect(text).toContain('[BLOCK 1] Erzähl-Auftrag');
    expect(text).toContain('[BLOCK 2] Kern-Setup');
    expect(text).toContain('[BLOCK 3] Begleit-Hauptfigur');
    expect(text).toContain('[BLOCK 4] Welt & Schauplatz');
    expect(text).toContain('[BLOCK 5] Auslöser & Konflikt');
    expect(text).not.toContain('[BLOCK 6]'); // Tonight has no object
    expect(text).not.toContain('[BLOCK 7]'); // Tonight has no virtue
    expect(text).not.toContain('[BLOCK 8]'); // no injection
    expect(text).not.toContain('WICHTIG');
  });

  it('positions the WICHTIG block AT THE TOP when freeformPrompt is set', () => {
    const seed = makeTonightSeed({
      tonight: { pitchId: PITCH_BORIAN.id, freeformPrompt: 'Mit einem Lied am Ende.' },
    });
    const text = buildTonightSeed({ seed, pitch: PITCH_BORIAN, injectedCardId: null });
    const wichtigIdx = text.indexOf('WICHTIG');
    const block1Idx = text.indexOf('[BLOCK 1]');
    expect(wichtigIdx).toBeGreaterThanOrEqual(0);
    expect(wichtigIdx).toBeLessThan(block1Idx);
    expect(text).toContain('Mit einem Lied am Ende.');
  });

  it('adds the Lore-Schimmer block (BLOCK 8) when injectedCardId is provided', () => {
    const text = buildTonightSeed({
      seed: makeTonightSeed(),
      pitch: PITCH_BORIAN,
      injectedCardId: 'hero-owl-hoorn',
    });
    expect(text).toContain('[BLOCK 8] Lore-Schimmer');
    expect(text).toContain('Hoorn');
  });

  it('omits Lore-Schimmer block silently when injectedCardId is unknown', () => {
    const text = buildTonightSeed({
      seed: makeTonightSeed(),
      pitch: PITCH_BORIAN,
      injectedCardId: 'unknown-card-id',
    });
    expect(text).not.toContain('[BLOCK 8]');
  });

  it('renders the child as main character — not the hero card', () => {
    const text = buildTonightSeed({
      seed: makeTonightSeed(),
      pitch: PITCH_BORIAN,
      injectedCardId: null,
    });
    expect(text).toContain('Marit ist die Hauptfigur');
    expect(text).toContain('zentrale Begleiter neben Marit');
    expect(text).not.toMatch(/Borian[^\n]*Hauptfigur/);
  });

  it('renders the EN variant symmetrically', () => {
    const seed = makeTonightSeed({ bookLanguage: 'en' });
    const text = buildTonightSeed({
      seed,
      pitch: PITCH_BORIAN,
      injectedCardId: 'hero-owl-hoorn',
    });
    expect(text).toContain('[BLOCK 1] Storytelling assignment');
    expect(text).toContain('[BLOCK 2] Core setup');
    expect(text).toContain('[BLOCK 3] Companion main character');
    expect(text).toContain('[BLOCK 4] World & Setting');
    expect(text).toContain('[BLOCK 5] Trigger & Conflict');
    expect(text).toContain('[BLOCK 8] Lore-Shimmer');
    expect(text).toContain('Marit is the main character');
    expect(text).not.toContain('Hauptfigur'); // no DE leakage
  });

  it('includes the pitch title + blurb in BLOCK 2', () => {
    const text = buildTonightSeed({
      seed: makeTonightSeed(),
      pitch: PITCH_BORIAN,
      injectedCardId: null,
    });
    expect(text).toContain(PITCH_BORIAN.i18n.de.title);
    expect(text).toContain(PITCH_BORIAN.i18n.de.blurb);
  });
});

describe('Mira Cards — buildSeed (Builder)', () => {
  it('renders the 3 required slots; no object/virtue blocks when not chosen', () => {
    const text = buildBuilderSeed({ seed: makeBuilderSeed(), injectedCardId: null });
    expect(text).toContain('[BLOCK 3] Begleit-Hauptfigur');
    expect(text).toContain('[BLOCK 4] Welt & Schauplatz');
    expect(text).toContain('[BLOCK 5] Auslöser & Konflikt');
    expect(text).not.toContain('[BLOCK 6]');
    expect(text).not.toContain('[BLOCK 7]');
  });

  it('adds BLOCK 6 (Object) with "KEINE Figur" instruction when object chosen', () => {
    const seed = makeBuilderSeed({
      builder: {
        heroId: 'hero-dragon-borian',
        settingId: 'setting-echo-wood',
        conflictId: 'conflict-lost-laugh',
        optionalObjectId: 'object-paper-boat',
      },
    });
    const text = buildBuilderSeed({ seed, injectedCardId: null });
    expect(text).toContain('[BLOCK 6] Gegenstand');
    expect(text).toContain('KEINE Figur');
    expect(text).toMatch(/spricht NICHT/);
    expect(text).toContain('Faltin');
  });

  it('adds BLOCK 7 (Virtue) with "innere Qualität" instruction when virtue chosen', () => {
    const seed = makeBuilderSeed({
      builder: {
        heroId: 'hero-dragon-borian',
        settingId: 'setting-echo-wood',
        conflictId: 'conflict-lost-laugh',
        optionalVirtueId: 'virtue-courage',
      },
    });
    const text = buildBuilderSeed({ seed, injectedCardId: null });
    expect(text).toContain('[BLOCK 7] Tugend');
    expect(text).toContain('innere Qualität');
    expect(text).toContain('Der Mut');
  });

  it('omits Pitch line when called from Builder path', () => {
    const text = buildBuilderSeed({ seed: makeBuilderSeed(), injectedCardId: null });
    expect(text).not.toContain('Pitch (Titel');
  });
});

describe('Mira Cards — buildSeed block helpers', () => {
  it('buildWichtigBlock — DE wording', () => {
    const out = buildWichtigBlock('Nicht trauriges Ende.', 'de');
    expect(out).toContain('‼️ WICHTIG');
    expect(out).toContain('Nicht trauriges Ende.');
  });

  it('buildErzaehlAuftragBlock — uses the child name', () => {
    const out = buildErzaehlAuftragBlock('Marit', 5, 'de');
    expect(out).toContain('Marit, 5 Jahre');
    expect(out).toContain('Marit ist die Hauptfigur');
  });

  it('buildKernSetupBlock — renders hero label as "neben <childName>"', () => {
    const out = buildKernSetupBlock({
      locale: 'de',
      heroId: 'hero-dragon-borian',
      settingId: 'setting-echo-wood',
      conflictId: 'conflict-lost-laugh',
      childName: 'Marit',
    });
    expect(out).toContain('Zentrale Figur neben Marit: Borian');
    expect(out).toContain('Schauplatz: Der Echo-Wald');
    expect(out).toContain('Auslöser / Konflikt: Das verlorene Lachen');
  });

  it('buildHeroBlock — labels bio/strength/quirk and uses the child name', () => {
    const out = buildHeroBlock('hero-dragon-borian', 'Marit', 'de')!;
    expect(out).toContain('Begleit-Hauptfigur');
    expect(out).toContain('Marit');
    expect(out).toContain('Hintergrund:');
    expect(out).toContain('Stärke:');
    expect(out).toContain('Eigenheit:');
  });

  it('buildSettingBlock — explicitly states "KEINE Figur"', () => {
    const out = buildSettingBlock('setting-echo-wood', 'de')!;
    expect(out).toContain('Welt & Schauplatz');
    expect(out).toContain('KEINE Figur');
    expect(out).toContain('Der Echo-Wald');
  });

  it('buildConflictBlock — explicitly states "keine Figur"', () => {
    const out = buildConflictBlock('conflict-lost-laugh', 'de')!;
    expect(out).toContain('Auslöser & Konflikt');
    expect(out).toContain('keine Figur');
  });

  it('buildObjectBlock — strong NO-dialogue instruction', () => {
    const out = buildObjectBlock('object-paper-boat', 'Marit', 'de')!;
    expect(out).toContain('[BLOCK 6] Gegenstand');
    expect(out).toContain('magisches WERKZEUG');
    expect(out).toContain('spricht NICHT');
    expect(out).toContain('führt KEINEN Dialog');
    expect(out).toContain('BENUTZT');
    expect(out).toContain('Marit');
  });

  it('buildVirtueBlock — explicit "do not personify" instruction', () => {
    const out = buildVirtueBlock('virtue-courage', 'Marit', 'de')!;
    expect(out).toContain('[BLOCK 7] Tugend');
    expect(out).toContain('innere Qualität');
    expect(out).toContain('Personifiziere die Tugend NICHT');
  });

  it('buildLoreSchimmerBlock — uses persona.bio when available, else whisper', () => {
    const heroOut = buildLoreSchimmerBlock('hero-owl-hoorn', 'de')!;
    expect(heroOut).toContain('Hoorn');
    expect(heroOut).toContain('mausgrau');

    const settingOut = buildLoreSchimmerBlock('setting-echo-wood', 'de')!;
    expect(settingOut).toContain('Der Echo-Wald');
  });

  it('buildLoreSchimmerBlock — returns null when card id is unknown', () => {
    expect(buildLoreSchimmerBlock('nope', 'de')).toBeNull();
  });
});

describe('Mira Cards — buildSeed object cards are NOT characters', () => {
  it('object persona has no pronoun and no name field (cleanup verified)', () => {
    // Smoke check on the underlying data — see also mira-cards-pools tests.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const data = require('@/lib/data/mira-cards/cards.json') as {
      cards: Array<{ archetype: string; i18n: { de: { persona?: Record<string, unknown> } } }>;
    };
    const objects = data.cards.filter((c) => c.archetype === 'object');
    expect(objects.length).toBeGreaterThan(0);
    for (const c of objects) {
      const persona = c.i18n.de.persona;
      expect(persona).toBeDefined();
      expect((persona as Record<string, unknown>).pronoun).toBeUndefined();
      expect((persona as Record<string, unknown>).name).toBeUndefined();
    }
  });

  it('Murmelo has been renamed to "der murmelnde Stein"', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const data = require('@/lib/data/mira-cards/cards.json') as {
      cards: Array<{ id: string; i18n: { de: { name: string }; en: { name: string } } }>;
    };
    const murmelo = data.cards.find((c) => c.id === 'object-talking-stone')!;
    expect(murmelo.i18n.de.name).toBe('Murmelo, der murmelnde Stein');
    expect(murmelo.i18n.en.name).toBe('Murmelo, the Murmuring Stone');
  });
});
