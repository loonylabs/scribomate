/**
 * Adaptive Ideation Persona Selection Tests
 *
 * Tests that verify the correct persona is selected for each user type
 * and that BookType guidance is correctly included.
 */

import { describe, it, expect } from 'vitest';
import { buildSystemMessage, buildUserMessage } from '@/lib/ai/prompts/whiteboard/adaptive-ideation.messages';
import { BookType } from '@/shared/config/book-types.config';
import {
  beiNullSystemMessageDe,
  beiNullPersonaCoreDe,
  beiNullSmartOptionsBlockDe,
  beiNullReadinessScoreBlockDe,
  loseIdeeSystemMessageDe,
  loseIdeePersonaCoreDe,
  loseIdeeSmartOptionsBlockDe,
  loseIdeeReadinessScoreBlockDe,
  klareIdeeSystemMessageDe,
  klareIdeePersonaCoreDe,
  klareIdeeSmartOptionsBlockDe,
  klareIdeeReadinessScoreBlockDe,
} from '@/lib/ai/prompts/de/whiteboard/adaptive-ideation/personas';
import {
  beiNullSystemMessageEn,
  beiNullPersonaCoreEn,
  beiNullSmartOptionsBlockEn,
  beiNullReadinessScoreBlockEn,
  loseIdeeSystemMessageEn,
  loseIdeePersonaCoreEn,
  loseIdeeSmartOptionsBlockEn,
  loseIdeeReadinessScoreBlockEn,
  klareIdeeSystemMessageEn,
  klareIdeePersonaCoreEn,
  klareIdeeSmartOptionsBlockEn,
  klareIdeeReadinessScoreBlockEn,
} from '@/lib/ai/prompts/en/whiteboard/adaptive-ideation/personas';

describe('buildSystemMessage - Persona Selection', () => {
  describe('German (de)', () => {
    it('uses IDEENGEBER persona for no_idea user type', () => {
      const systemMessage = buildSystemMessage('no_idea', 'Deutsch');

      // Verify IDEENGEBER persona keywords
      expect(systemMessage).toContain('IDEENGEBER');
      expect(systemMessage).toContain('bei NULL');
      expect(systemMessage).toContain('Generiere Ideen FÜR den Autor');

      // Verify other personas are NOT included
      expect(systemMessage).not.toContain('STRUKTURIERUNGS-PARTNER');
      expect(systemMessage).not.toContain('DETAILVERFEINERER');
    });

    it('uses STRUKTURIERUNGS-PARTNER persona for vague_idea user type', () => {
      const systemMessage = buildSystemMessage('vague_idea', 'Deutsch');

      // Verify STRUKTURIERUNGS-PARTNER persona keywords
      expect(systemMessage).toContain('STRUKTURIERUNGS-PARTNER');
      expect(systemMessage).toContain('VAGE IDEE');
      expect(systemMessage).toContain('Hilf dem Autor, vage Gedanken zu artikulieren');

      // Verify other personas are NOT included
      expect(systemMessage).not.toContain('IDEENGEBER');
      expect(systemMessage).not.toContain('DETAILVERFEINERER');
    });

    it('uses DETAILVERFEINERER persona for clear_idea user type', () => {
      const systemMessage = buildSystemMessage('clear_idea', 'Deutsch');

      // Verify DETAILVERFEINERER persona keywords
      expect(systemMessage).toContain('DETAILVERFEINERER');
      expect(systemMessage).toContain('KLARE VISION');
      expect(systemMessage).toContain('Vertiefe bestehende Ideen');

      // Verify other personas are NOT included
      expect(systemMessage).not.toContain('IDEENGEBER');
      expect(systemMessage).not.toContain('STRUKTURIERUNGS-PARTNER');
    });
  });

  describe('English (en)', () => {
    it('uses IDEA GENERATOR persona for no_idea user type', () => {
      const systemMessage = buildSystemMessage('no_idea', 'English');

      // Verify IDEA GENERATOR persona keywords
      expect(systemMessage).toContain('IDEA GENERATOR');
      expect(systemMessage).toContain('starts from ZERO');
      expect(systemMessage).toContain('Generate ideas FOR the author');

      // Verify other personas are NOT included
      expect(systemMessage).not.toContain('STRUCTURING PARTNER');
      expect(systemMessage).not.toContain('DETAIL REFINER');
    });

    it('uses STRUCTURING PARTNER persona for vague_idea user type', () => {
      const systemMessage = buildSystemMessage('vague_idea', 'English');

      // Verify STRUCTURING PARTNER persona keywords
      expect(systemMessage).toContain('STRUCTURING PARTNER');
      expect(systemMessage).toContain('VAGUE IDEA');

      // Verify other personas are NOT included
      expect(systemMessage).not.toContain('IDEA GENERATOR');
      expect(systemMessage).not.toContain('DETAIL REFINER');
    });

    it('uses DETAIL REFINER persona for clear_idea user type', () => {
      const systemMessage = buildSystemMessage('clear_idea', 'English');

      // Verify DETAIL REFINER persona keywords
      expect(systemMessage).toContain('DETAIL REFINER');
      expect(systemMessage).toContain('CLEAR VISION');

      // Verify other personas are NOT included
      expect(systemMessage).not.toContain('IDEA GENERATOR');
      expect(systemMessage).not.toContain('STRUCTURING PARTNER');
    });
  });
});

describe('buildSystemMessage - BookType Guidance', () => {
  describe('German (de)', () => {
    it('includes KINDERBUCH guidance for ChildrensBook', () => {
      const systemMessage = buildSystemMessage('vague_idea', 'Deutsch', BookType.ChildrensBook);

      expect(systemMessage).toContain('KINDERBUCH');
      expect(systemMessage).toContain('kindgerechten Protagonisten');
      expect(systemMessage).toContain('Freundschaft');
    });

    it('includes JUGENDBUCH guidance for YoungAdult', () => {
      const systemMessage = buildSystemMessage('vague_idea', 'Deutsch', BookType.YoungAdult);

      expect(systemMessage).toContain('JUGENDBUCH');
      expect(systemMessage).toContain('Coming-of-Age');
      expect(systemMessage).toContain('Teenageralter');
    });

    it('includes ROMAN guidance for Novel', () => {
      const systemMessage = buildSystemMessage('vague_idea', 'Deutsch', BookType.Novel);

      expect(systemMessage).toContain('ROMAN');
      expect(systemMessage).toContain('Erwachsene');
      expect(systemMessage).toContain('Moralische Ambiguität');
    });

  });

  describe('English (en)', () => {
    it('includes CHILDREN\'S BOOK guidance for ChildrensBook', () => {
      const systemMessage = buildSystemMessage('vague_idea', 'English', BookType.ChildrensBook);

      expect(systemMessage).toContain("CHILDREN'S BOOK");
      expect(systemMessage).toContain('child-appropriate protagonists');
    });

    it('includes YOUNG ADULT guidance for YoungAdult', () => {
      const systemMessage = buildSystemMessage('vague_idea', 'English', BookType.YoungAdult);

      expect(systemMessage).toContain('YOUNG ADULT');
      expect(systemMessage).toContain('coming-of-age');
    });

    it('includes NOVEL guidance for Novel', () => {
      const systemMessage = buildSystemMessage('vague_idea', 'English', BookType.Novel);

      expect(systemMessage).toContain('NOVEL');
      expect(systemMessage).toContain('Adults');
      expect(systemMessage).toContain('Moral ambiguity');
    });
  });
});

describe('buildSystemMessage - Topic Switch Content', () => {
  it('always includes topic switch rules in system message (German) for cache stability', () => {
    const systemMessage = buildSystemMessage('vague_idea', 'Deutsch');

    // System message always includes both modes for Gemini cache stability
    expect(systemMessage).toContain('Topic-Wechsel');
    expect(systemMessage).toContain('SLOT 3 MODUS: TOPIC-WECHSEL');
    expect(systemMessage).toContain('SLOT 3 MODUS: VERTIEFUNG');
  });

  it('always includes topic switch rules in system message (English) for cache stability', () => {
    const systemMessage = buildSystemMessage('vague_idea', 'English');

    // System message always includes both modes for Gemini cache stability
    expect(systemMessage).toContain('Topic-Switch');
    expect(systemMessage).toContain('SLOT 3 MODE: TOPIC-SWITCH');
    expect(systemMessage).toContain('SLOT 3 MODE: DEEPENING');
  });
});

describe('buildSystemMessage - All UserTypes have distinct personas', () => {
  const userTypes = ['no_idea', 'vague_idea', 'clear_idea'] as const;

  it('each user type has a unique persona (German)', () => {
    const messages = userTypes.map(type => buildSystemMessage(type, 'Deutsch'));

    // Extract first 500 chars of each (persona header area)
    const personaHeaders = messages.map(m => m.slice(0, 500));

    // All should be different
    expect(personaHeaders[0]).not.toBe(personaHeaders[1]);
    expect(personaHeaders[1]).not.toBe(personaHeaders[2]);
    expect(personaHeaders[0]).not.toBe(personaHeaders[2]);
  });

  it('each user type has a unique persona (English)', () => {
    const messages = userTypes.map(type => buildSystemMessage(type, 'English'));

    // Extract first 500 chars of each (persona header area)
    const personaHeaders = messages.map(m => m.slice(0, 500));

    // All should be different
    expect(personaHeaders[0]).not.toBe(personaHeaders[1]);
    expect(personaHeaders[1]).not.toBe(personaHeaders[2]);
    expect(personaHeaders[0]).not.toBe(personaHeaders[2]);
  });
});

describe('Persona modularization - composition equals legacy export', () => {
  it('beiNullSystemMessageDe = core + smartOptions + readiness', () => {
    expect(beiNullSystemMessageDe).toBe(
      `${beiNullPersonaCoreDe}${beiNullSmartOptionsBlockDe}${beiNullReadinessScoreBlockDe}`
    );
  });

  it('loseIdeeSystemMessageDe = core + smartOptions + readiness', () => {
    expect(loseIdeeSystemMessageDe).toBe(
      `${loseIdeePersonaCoreDe}${loseIdeeSmartOptionsBlockDe}${loseIdeeReadinessScoreBlockDe}`
    );
  });

  it('klareIdeeSystemMessageDe = core + smartOptions + readiness', () => {
    expect(klareIdeeSystemMessageDe).toBe(
      `${klareIdeePersonaCoreDe}${klareIdeeSmartOptionsBlockDe}${klareIdeeReadinessScoreBlockDe}`
    );
  });

  it('beiNullSystemMessageEn = core + smartOptions + readiness', () => {
    expect(beiNullSystemMessageEn).toBe(
      `${beiNullPersonaCoreEn}${beiNullSmartOptionsBlockEn}${beiNullReadinessScoreBlockEn}`
    );
  });

  it('loseIdeeSystemMessageEn = core + smartOptions + readiness', () => {
    expect(loseIdeeSystemMessageEn).toBe(
      `${loseIdeePersonaCoreEn}${loseIdeeSmartOptionsBlockEn}${loseIdeeReadinessScoreBlockEn}`
    );
  });

  it('klareIdeeSystemMessageEn = core + smartOptions + readiness', () => {
    expect(klareIdeeSystemMessageEn).toBe(
      `${klareIdeePersonaCoreEn}${klareIdeeSmartOptionsBlockEn}${klareIdeeReadinessScoreBlockEn}`
    );
  });

  it('every smartOptions block contains a SMART OPTIONS heading (DE)', () => {
    expect(beiNullSmartOptionsBlockDe).toContain('SMART OPTIONS');
    expect(loseIdeeSmartOptionsBlockDe).toContain('SMART OPTIONS');
    expect(klareIdeeSmartOptionsBlockDe).toContain('SMART OPTIONS');
  });

  it('every smartOptions block contains a SMART OPTIONS heading (EN)', () => {
    expect(beiNullSmartOptionsBlockEn).toContain('SMART OPTIONS');
    expect(loseIdeeSmartOptionsBlockEn).toContain('SMART OPTIONS');
    expect(klareIdeeSmartOptionsBlockEn).toContain('SMART OPTIONS');
  });

  it('persona core never contains a SMART OPTIONS heading (DE)', () => {
    // Core is the persona without the smartOptions sub-block — used by light mode.
    expect(beiNullPersonaCoreDe).not.toContain('SMART OPTIONS');
    expect(loseIdeePersonaCoreDe).not.toContain('SMART OPTIONS');
    expect(klareIdeePersonaCoreDe).not.toContain('SMART OPTIONS');
  });

  it('persona core never contains a SMART OPTIONS heading (EN)', () => {
    expect(beiNullPersonaCoreEn).not.toContain('SMART OPTIONS');
    expect(loseIdeePersonaCoreEn).not.toContain('SMART OPTIONS');
    expect(klareIdeePersonaCoreEn).not.toContain('SMART OPTIONS');
  });
});

describe('buildSystemMessage - light mode (AI-to-AI pipeline calls)', () => {
  describe('German (de)', () => {
    it('skips the persona SMART OPTIONS sub-block', () => {
      const light = buildSystemMessage('no_idea', 'Deutsch', undefined, undefined, 'light');
      expect(light).not.toContain('SMART OPTIONS (Autor startet ohne Buchidee)');
    });

    it('skips the entire smart options slot-rules block', () => {
      const light = buildSystemMessage('vague_idea', 'Deutsch', undefined, undefined, 'light');
      // Heading from buildSmartOptionsRulesDe
      expect(light).not.toContain('SMART OPTIONS REGEL - SLOT-BASIERTE GENERIERUNG');
      // Slot 3 mode names
      expect(light).not.toContain('SLOT 3 MODUS: TOPIC-WECHSEL');
      expect(light).not.toContain('SLOT 3 MODUS: VERTIEFUNG');
    });

    it('uses the light JSON contract (no smartOptions field)', () => {
      const light = buildSystemMessage('vague_idea', 'Deutsch', undefined, undefined, 'light');
      expect(light).toContain('ANTWORTFORMAT (JSON');
      expect(light).toContain('"assistantMessage"');
      expect(light).toContain('"readinessScore"');
      expect(light).not.toContain('"smartOptions"');
    });

    it('keeps the persona core (DETAILVERFEINERER for clear_idea)', () => {
      const light = buildSystemMessage('clear_idea', 'Deutsch', undefined, undefined, 'light');
      expect(light).toContain('DETAILVERFEINERER');
      expect(light).toContain('Vertiefe bestehende Ideen');
    });

    it('keeps the readiness score block', () => {
      const light = buildSystemMessage('vague_idea', 'Deutsch', undefined, undefined, 'light');
      expect(light).toContain('READINESS SCORE');
    });

    it('keeps BookType guidance', () => {
      const light = buildSystemMessage('vague_idea', 'Deutsch', BookType.ChildrensBook, undefined, 'light');
      expect(light).toContain('KINDERBUCH');
    });

    it('is materially shorter than the full system message', () => {
      const full = buildSystemMessage('vague_idea', 'Deutsch');
      const light = buildSystemMessage('vague_idea', 'Deutsch', undefined, undefined, 'light');
      // The smartOptions slot-rules block alone is ~200 lines (~6 000 chars)
      expect(full.length - light.length).toBeGreaterThan(4000);
    });
  });

  describe('English (en)', () => {
    it('skips the persona SMART OPTIONS sub-block', () => {
      const light = buildSystemMessage('no_idea', 'English', undefined, undefined, 'light');
      expect(light).not.toContain('SMART OPTIONS (Author starts without book idea)');
    });

    it('skips the entire smart options slot-rules block', () => {
      const light = buildSystemMessage('vague_idea', 'English', undefined, undefined, 'light');
      expect(light).not.toContain('SMART OPTIONS RULE - SLOT-BASED GENERATION');
      expect(light).not.toContain('SLOT 3 MODE: TOPIC-SWITCH');
      expect(light).not.toContain('SLOT 3 MODE: DEEPENING');
    });

    it('uses the light JSON contract (no smartOptions field)', () => {
      const light = buildSystemMessage('vague_idea', 'English', undefined, undefined, 'light');
      expect(light).toContain('RESPONSE FORMAT (JSON');
      expect(light).toContain('"assistantMessage"');
      expect(light).toContain('"readinessScore"');
      expect(light).not.toContain('"smartOptions"');
    });

    it('keeps the persona core (DETAIL REFINER for clear_idea)', () => {
      const light = buildSystemMessage('clear_idea', 'English', undefined, undefined, 'light');
      expect(light).toContain('DETAIL REFINER');
    });

    it('is materially shorter than the full system message', () => {
      const full = buildSystemMessage('vague_idea', 'English');
      const light = buildSystemMessage('vague_idea', 'English', undefined, undefined, 'light');
      expect(full.length - light.length).toBeGreaterThan(4000);
    });
  });

  it('full mode is the default when mode is omitted', () => {
    const omitted = buildSystemMessage('vague_idea', 'Deutsch');
    const explicitFull = buildSystemMessage('vague_idea', 'Deutsch', undefined, undefined, 'full');
    expect(omitted).toBe(explicitFull);
  });
});

describe('buildUserMessage - light mode skips Slot 3 indicator', () => {
  const baseParams = {
    currentMessage: 'Test message',
    conversationHistory: [],
    context: {},
  };

  it('full mode (default) includes the Slot 3 mode line (DE)', () => {
    const userMessage = buildUserMessage({
      ...baseParams,
      language: 'Deutsch',
      showTopicSwitch: false,
    });
    expect(userMessage).toContain('SLOT 3 MODUS:');
  });

  it('light mode skips the Slot 3 mode line (DE)', () => {
    const userMessage = buildUserMessage({
      ...baseParams,
      language: 'Deutsch',
      showTopicSwitch: false,
      mode: 'light',
    });
    expect(userMessage).not.toContain('SLOT 3 MODUS:');
  });

  it('full mode (default) includes the Slot 3 mode line (EN)', () => {
    const userMessage = buildUserMessage({
      ...baseParams,
      language: 'English',
      showTopicSwitch: false,
    });
    expect(userMessage).toContain('SLOT 3 MODE:');
  });

  it('light mode skips the Slot 3 mode line (EN)', () => {
    const userMessage = buildUserMessage({
      ...baseParams,
      language: 'English',
      showTopicSwitch: false,
      mode: 'light',
    });
    expect(userMessage).not.toContain('SLOT 3 MODE:');
  });
});
