/**
 * Smart Options Rules Unit Tests
 *
 * Tests the slot-based smart options prompt generation.
 * After the cache-stability refactor:
 * - buildSmartOptionsRulesDe/En() no longer takes a showTopicSwitch parameter
 * - The output ALWAYS includes both topic-switch AND deepening instructions
 * - The actual mode is controlled via formatSlot3ModeDe/En() in the user message
 */

import { describe, it, expect } from 'vitest';
import { buildSmartOptionsRulesDe, formatSlot3ModeDe } from '@/lib/ai/prompts/de/whiteboard/adaptive-ideation/shared-rules';
import { buildSmartOptionsRulesEn, formatSlot3ModeEn } from '@/lib/ai/prompts/en/whiteboard/adaptive-ideation/shared-rules';

describe('Smart Options Rules - German', () => {
  it('always includes all slot definitions', () => {
    const rules = buildSmartOptionsRulesDe();

    // Slot 1 should be deepening
    expect(rules).toContain('SLOT 1 (smartOptions[0]): VERTIEFUNG');
    // Slot 2 should be deepening
    expect(rules).toContain('SLOT 2 (smartOptions[1]): VERTIEFUNG');
    // Slot 3 references user message mode
    expect(rules).toContain('SLOT 3 (smartOptions[2]): MODUS WIRD PER USER-MESSAGE GESTEUERT');
  });

  it('includes current topic definition', () => {
    const rules = buildSmartOptionsRulesDe();

    expect(rules).toContain('WAS IST DAS "AKTUELLE THEMA"?');
    expect(rules).toContain('Deiner LETZTEN Frage/Aussage an den Nutzer');
  });

  it('always includes topic-switch formulation examples (for cache stability)', () => {
    const rules = buildSmartOptionsRulesDe();

    // Topic switch examples should ALWAYS be present now
    expect(rules).toContain('Lass uns über die Welt meiner Geschichte sprechen');
    expect(rules).toContain('Ich möchte über meine Leser sprechen');
    expect(rules).toContain('Wie wäre es mit den Charakteren?');
  });

  it('always includes deepening examples for Slot 1 & 2', () => {
    const rules = buildSmartOptionsRulesDe();

    // Slot 1 examples
    expect(rules).toContain("'Der Herr der Ringe' hat mich fasziniert");
    expect(rules).toContain('Harry Potter hat meine Kindheit geprägt');

    // Slot 2 examples
    expect(rules).toContain('düstere Fantasy-Atmosphären');
    expect(rules).toContain('Filme inspirieren mich');
  });

  it('marks topic-switch as WRONG for Slot 1 & 2', () => {
    const rules = buildSmartOptionsRulesDe();

    expect(rules).toContain('"Ich möchte über die Charaktere sprechen" (= Topic-Wechsel!)');
    expect(rules).toContain('"Lass uns über die Handlung sprechen" (= Topic-Wechsel!)');
  });

  it('always includes TOPIC_AWARENESS_RULES', () => {
    const rules = buildSmartOptionsRulesDe();

    expect(rules).toContain('BOOK-CREATOR TOPICS');
    expect(rules).toContain('GENRE (Art der Geschichte)');
    expect(rules).toContain('SETTING (Die Welt der Geschichte)');
    expect(rules).toContain('CHARACTER (Die Figuren)');
  });

  it('always includes topic analysis instructions (PFLICHTANALYSE)', () => {
    const rules = buildSmartOptionsRulesDe();

    expect(rules).toContain('PFLICHTANALYSE: WIE FINDEST DU DAS AM WENIGSTEN BESPROCHENE TOPIC?');
    expect(rules).toContain('DURCHSUCHE den gesamten Gesprächsverlauf');
    expect(rules).toContain('RANKE alle 8 Topics');
    expect(rules).toContain('WÄHLE das EINE Topic mit dem NIEDRIGSTEN Score');
  });

  it('always includes scoring methodology for topics', () => {
    const rules = buildSmartOptionsRulesDe();

    expect(rules).toContain('Score von 0-10');
    expect(rules).toContain('0-2: Nicht erwähnt oder nur beiläufig');
    expect(rules).toContain('9-10: Ausführlich erkundet, reiche Details');
  });

  it('always includes priority order for ties', () => {
    const rules = buildSmartOptionsRulesDe();

    expect(rules).toContain('Priorität: Genre > Character > Setting > Plot > Audience > Narrative > Style > Section');
  });

  it('explicitly forbids combining topics', () => {
    const rules = buildSmartOptionsRulesDe();

    expect(rules).toContain('NIEMALS Topics kombinieren');
    expect(rules).toContain('Nenne GENAU EIN spezifisches Topic');
  });

  it('includes both mode summaries', () => {
    const rules = buildSmartOptionsRulesDe();

    // Topic-switch mode summary
    expect(rules).toContain('NUR SLOT 3 darf ein Topic-Wechsel sein');
    expect(rules).toContain('Slots 1 & 2 MÜSSEN vertiefen');

    // Deepening mode summary
    expect(rules).toContain('Alle 3 Slots vertiefen das AKTUELLE Thema');
  });

  it('includes anti-pattern example', () => {
    const rules = buildSmartOptionsRulesDe();

    expect(rules).toContain('FALSCHER OUTPUT (TU DAS NIEMALS!)');
    expect(rules).toContain('KORREKTER OUTPUT');
  });

  it('references user message mode indicators', () => {
    const rules = buildSmartOptionsRulesDe();

    expect(rules).toContain('SLOT 3 MODUS: TOPIC-WECHSEL');
    expect(rules).toContain('SLOT 3 MODUS: VERTIEFUNG');
  });

  it('produces identical output on every call (cache stability)', () => {
    const rules1 = buildSmartOptionsRulesDe();
    const rules2 = buildSmartOptionsRulesDe();
    expect(rules1).toBe(rules2);
  });
});

describe('Smart Options Rules - English', () => {
  it('always includes all slot definitions', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('SLOT 1 (smartOptions[0]): DEEPENING');
    expect(rules).toContain('SLOT 2 (smartOptions[1]): DEEPENING');
    expect(rules).toContain('SLOT 3 (smartOptions[2]): MODE CONTROLLED VIA USER MESSAGE');
  });

  it('includes current topic definition', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('WHAT IS THE "CURRENT TOPIC"?');
    expect(rules).toContain('Your LAST question/statement to the user');
  });

  it('always includes topic-switch formulation examples (for cache stability)', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain("Let's talk about the world of my story");
    expect(rules).toContain('I want to talk about my readers');
    expect(rules).toContain('How about the characters?');
  });

  it('always includes TOPIC_AWARENESS_RULES', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('BOOK-CREATOR TOPICS');
    expect(rules).toContain('GENRE (Type of Story)');
    expect(rules).toContain('SETTING (The World of the Story)');
    expect(rules).toContain('CHARACTER (The Characters)');
  });

  it('always includes topic analysis instructions', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('REQUIRED ANALYSIS: HOW TO FIND THE LEAST DISCUSSED TOPIC?');
    expect(rules).toContain('SCAN the entire conversation history');
    expect(rules).toContain('RANK all 8 topics');
    expect(rules).toContain('SELECT the ONE topic with the LOWEST score');
  });

  it('includes scoring methodology for topics', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('score of 0-10');
    expect(rules).toContain('0-2: Not mentioned or only in passing');
    expect(rules).toContain('9-10: Thoroughly explored, rich details');
  });

  it('includes priority order for ties', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('Priority: Genre > Character > Setting > Plot > Audience > Narrative > Style > Section');
  });

  it('explicitly forbids combining topics', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('NEVER combine topics');
    expect(rules).toContain('Name EXACTLY ONE specific topic');
  });

  it('includes both mode summaries', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('ONLY SLOT 3 may be a topic switch');
    expect(rules).toContain('Slots 1 & 2 MUST deepen');
    expect(rules).toContain('All 3 slots deepen the CURRENT topic');
  });

  it('includes anti-pattern example', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('WRONG OUTPUT (DO NOT DO THIS!)');
    expect(rules).toContain('CORRECT OUTPUT');
  });

  it('references user message mode indicators', () => {
    const rules = buildSmartOptionsRulesEn();

    expect(rules).toContain('SLOT 3 MODE: TOPIC-SWITCH');
    expect(rules).toContain('SLOT 3 MODE: DEEPENING');
  });

  it('produces identical output on every call (cache stability)', () => {
    const rules1 = buildSmartOptionsRulesEn();
    const rules2 = buildSmartOptionsRulesEn();
    expect(rules1).toBe(rules2);
  });
});

describe('formatSlot3Mode - User Message Indicators', () => {
  it('returns TOPIC-WECHSEL when showTopicSwitch=true (German)', () => {
    expect(formatSlot3ModeDe(true)).toBe('SLOT 3 MODUS: TOPIC-WECHSEL');
  });

  it('returns VERTIEFUNG when showTopicSwitch=false (German)', () => {
    expect(formatSlot3ModeDe(false)).toBe('SLOT 3 MODUS: VERTIEFUNG');
  });

  it('returns TOPIC-SWITCH when showTopicSwitch=true (English)', () => {
    expect(formatSlot3ModeEn(true)).toBe('SLOT 3 MODE: TOPIC-SWITCH');
  });

  it('returns DEEPENING when showTopicSwitch=false (English)', () => {
    expect(formatSlot3ModeEn(false)).toBe('SLOT 3 MODE: DEEPENING');
  });
});

describe('Consistency between DE and EN', () => {
  it('both languages have same slot structure', () => {
    const rulesDe = buildSmartOptionsRulesDe();
    const rulesEn = buildSmartOptionsRulesEn();

    // Both should have 3 slots
    expect(rulesDe).toContain('SLOT 1');
    expect(rulesDe).toContain('SLOT 2');
    expect(rulesDe).toContain('SLOT 3');
    expect(rulesEn).toContain('SLOT 1');
    expect(rulesEn).toContain('SLOT 2');
    expect(rulesEn).toContain('SLOT 3');

    // Both should have array references
    expect(rulesDe).toContain('smartOptions[0]');
    expect(rulesDe).toContain('smartOptions[1]');
    expect(rulesDe).toContain('smartOptions[2]');
    expect(rulesEn).toContain('smartOptions[0]');
    expect(rulesEn).toContain('smartOptions[1]');
    expect(rulesEn).toContain('smartOptions[2]');
  });

  it('both languages always include both modes (for cache stability)', () => {
    const rulesDe = buildSmartOptionsRulesDe();
    const rulesEn = buildSmartOptionsRulesEn();

    // German includes both modes
    expect(rulesDe).toContain('TOPIC-WECHSEL');
    expect(rulesDe).toContain('VERTIEFUNG');
    expect(rulesDe).toContain('SLOT 3 MODUS: TOPIC-WECHSEL');
    expect(rulesDe).toContain('SLOT 3 MODUS: VERTIEFUNG');

    // English includes both modes
    expect(rulesEn).toContain('TOPIC-SWITCH');
    expect(rulesEn).toContain('DEEPENING');
    expect(rulesEn).toContain('SLOT 3 MODE: TOPIC-SWITCH');
    expect(rulesEn).toContain('SLOT 3 MODE: DEEPENING');
  });
});
