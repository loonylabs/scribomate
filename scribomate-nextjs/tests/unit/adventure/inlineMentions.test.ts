/**
 * inlineMentions — parser + sanitiser for `[[id|displayText]]` markers in
 * adventure narration.
 *
 * Replaces the legacy `mentionedEntities: string[]` array + regex-rebuild
 * pattern. Regression guard for the 'alte Tagebuch' ("old diary") bug: the
 * skeleton had `"Altes Tagebuch"` (German strong declension), the LLM wrote
 * `"das alte Tagebuch"` (weak declension after the definite article), the old
 * word-boundary regex never matched → no underline. Inline markers eliminate
 * that gap.
 */
import { describe, it, expect } from 'vitest';
import {
  parseInlineMentions,
  extractMentionIds,
  stripMentionMarkers,
  sanitizeMentionMarkers,
  buildMinigameMarkerId,
  MENTION_MARKER_REGEX,
} from '@/lib/services/adventure/inlineMentions';
import type { AdventureSkeleton } from '@/shared/types/adventure.types';
import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';

const skeleton: AdventureSkeleton = {
  schemaVersion: 1,
  beats: [],
  npcs: [
    {
      id: 'fidibus_der_drache',
      name: { de: 'Fidibus', en: 'Fidibus' },
      role: { de: 'Drache', en: 'Dragon' },
      dialogueHints: { de: '', en: '' },
      initialStatus: 'friendly',
    },
  ],
  locations: [
    {
      id: 'forsthaus_stube',
      name: { de: 'Stube', en: 'Living Room' },
      description: { de: '', en: '' },
      biome: 'forest',
      npcIds: [],
      connectionIds: [],
      interactables: [
        {
          id: 'geheimnisvolles_tagebuch',
          name: { de: 'Altes Tagebuch', en: 'Old Diary' },
          look: { text: { de: '', en: '' } },
          tier: 'chain',
          defaultGateMessage: { de: '', en: '' },
        },
      ],
    },
  ],
  items: [
    {
      id: 'item_alter_schluessel',
      name: { de: 'Alter Schlüssel', en: 'Old Key' },
      purpose: 'optional',
      pickupable: true,
      description: { de: '', en: '' },
      initialLocation: 'forsthaus_stube',
    },
  ],
  startBeatId: 1,
  startLocationId: 'forsthaus_stube',
  winCondition: { de: '', en: '' },
  failCondition: { de: '', en: '' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: {
    name: { de: 'Marit', en: 'Marit' },
    look: { text: { de: '', en: '' } },
  },
};

describe('MENTION_MARKER_REGEX', () => {
  it('matches a single marker', () => {
    const matches = Array.from('[[foo|Bar]]'.matchAll(MENTION_MARKER_REGEX));
    expect(matches).toHaveLength(1);
    expect(matches[0][1]).toBe('foo');
    expect(matches[0][2]).toBe('Bar');
  });

  it('does not match a marker without pipe', () => {
    const matches = Array.from('[[foo]]'.matchAll(MENTION_MARKER_REGEX));
    expect(matches).toHaveLength(0);
  });
});

describe('parseInlineMentions', () => {
  it('returns empty array for empty text', () => {
    expect(parseInlineMentions('')).toEqual([]);
  });

  it('returns single text segment when no markers present', () => {
    expect(parseInlineMentions('Hello world.')).toEqual([
      { kind: 'text', text: 'Hello world.' },
    ]);
  });

  it('parses a single marker mid-sentence', () => {
    const result = parseInlineMentions(
      'Marit sieht das [[geheimnisvolles_tagebuch|alte Tagebuch]] auf dem Tisch.',
    );
    expect(result).toEqual([
      { kind: 'text', text: 'Marit sieht das ' },
      { kind: 'mention', id: 'geheimnisvolles_tagebuch', text: 'alte Tagebuch' },
      { kind: 'text', text: ' auf dem Tisch.' },
    ]);
  });

  it('parses multiple markers', () => {
    const result = parseInlineMentions(
      '[[fidibus_der_drache|Fidibus]] zeigt auf das [[geheimnisvolles_tagebuch|alte Tagebuch]].',
    );
    expect(result.filter((s) => s.kind === 'mention')).toHaveLength(2);
    expect(result[0]).toEqual({ kind: 'mention', id: 'fidibus_der_drache', text: 'Fidibus' });
  });

  it('handles marker at start of text', () => {
    const result = parseInlineMentions('[[foo|Bar]] hinten.');
    expect(result[0]).toEqual({ kind: 'mention', id: 'foo', text: 'Bar' });
    expect(result[1]).toEqual({ kind: 'text', text: ' hinten.' });
  });

  it('handles marker at end of text', () => {
    const result = parseInlineMentions('Vorne [[foo|Bar]]');
    expect(result[0]).toEqual({ kind: 'text', text: 'Vorne ' });
    expect(result[1]).toEqual({ kind: 'mention', id: 'foo', text: 'Bar' });
    expect(result).toHaveLength(2);
  });

  it('handles markers with umlauts and German characters in displayText', () => {
    const result = parseInlineMentions('Du siehst eine [[item_kraeuter|Tüte Kräuter]].');
    expect(result[1]).toEqual({ kind: 'mention', id: 'item_kraeuter', text: 'Tüte Kräuter' });
  });

  it('treats marker with empty id as plain text', () => {
    const result = parseInlineMentions('[[|displayOnly]]');
    expect(result).toEqual([{ kind: 'text', text: '[[|displayOnly]]' }]);
  });

  it('treats marker without pipe as plain text', () => {
    const result = parseInlineMentions('[[bareId]]');
    expect(result).toEqual([{ kind: 'text', text: '[[bareId]]' }]);
  });

  it('preserves same id appearing in multiple markers (no first-match-only dedup)', () => {
    const result = parseInlineMentions(
      '[[foo|Erstes]] und [[foo|Zweites]].',
    );
    const mentions = result.filter((s) => s.kind === 'mention');
    expect(mentions).toHaveLength(2);
    expect(mentions[0]).toMatchObject({ id: 'foo', text: 'Erstes' });
    expect(mentions[1]).toMatchObject({ id: 'foo', text: 'Zweites' });
  });
});

describe('extractMentionIds', () => {
  it('returns ids in occurrence order', () => {
    const ids = extractMentionIds(
      '[[c|C]] then [[a|A]] then [[b|B]]',
    );
    expect(ids).toEqual(['c', 'a', 'b']);
  });

  it('preserves duplicates', () => {
    const ids = extractMentionIds('[[x|X1]] [[x|X2]] [[x|X3]]');
    expect(ids).toEqual(['x', 'x', 'x']);
  });

  it('skips malformed markers', () => {
    const ids = extractMentionIds('[[good|Yes]] [[|bad]] [[also_bad]]');
    expect(ids).toEqual(['good']);
  });

  it('returns empty array for plain text', () => {
    expect(extractMentionIds('Nothing here.')).toEqual([]);
  });
});

describe('stripMentionMarkers', () => {
  it('replaces markers with their displayText', () => {
    const result = stripMentionMarkers(
      'Marit sieht das [[geheimnisvolles_tagebuch|alte Tagebuch]].',
    );
    expect(result).toBe('Marit sieht das alte Tagebuch.');
  });

  it('handles multiple markers', () => {
    const result = stripMentionMarkers('[[a|A]] und [[b|B]].');
    expect(result).toBe('A und B.');
  });

  it('leaves plain text untouched', () => {
    expect(stripMentionMarkers('No markers here.')).toBe('No markers here.');
  });

  it('leaves malformed markers untouched', () => {
    expect(stripMentionMarkers('[[bare]] and [[|empty]]')).toBe(
      '[[bare]] and [[|empty]]',
    );
  });
});

describe('sanitizeMentionMarkers', () => {
  it('keeps markup for known interactable ids', () => {
    const { text, validIds } = sanitizeMentionMarkers(
      'Du siehst das [[geheimnisvolles_tagebuch|alte Tagebuch]].',
      skeleton,
    );
    expect(text).toBe('Du siehst das [[geheimnisvolles_tagebuch|alte Tagebuch]].');
    expect(validIds).toEqual(['geheimnisvolles_tagebuch']);
  });

  it('keeps markup for known npc ids', () => {
    const { text, validIds } = sanitizeMentionMarkers(
      '[[fidibus_der_drache|Fidibus]] hüpft.',
      skeleton,
    );
    expect(text).toBe('[[fidibus_der_drache|Fidibus]] hüpft.');
    expect(validIds).toEqual(['fidibus_der_drache']);
  });

  it('keeps markup for known item ids', () => {
    const { text, validIds } = sanitizeMentionMarkers(
      'Du nimmst den [[item_alter_schluessel|alten Schlüssel]].',
      skeleton,
    );
    expect(validIds).toEqual(['item_alter_schluessel']);
    expect(text).toContain('[[item_alter_schluessel|alten Schlüssel]]');
  });

  it('keeps PLAYER_SELF_TARGET_ID as always valid', () => {
    const { text, validIds } = sanitizeMentionMarkers(
      `Du sprichst zu [[${PLAYER_SELF_TARGET_ID}|dir selbst]].`,
      skeleton,
    );
    expect(validIds).toEqual([PLAYER_SELF_TARGET_ID]);
    expect(text).toContain(`[[${PLAYER_SELF_TARGET_ID}|dir selbst]]`);
  });

  it('strips markup for unknown ids but keeps displayText', () => {
    const { text, validIds } = sanitizeMentionMarkers(
      'Du triffst [[hallucinated_dragon|einen Drachen]] im Wald.',
      skeleton,
    );
    expect(text).toBe('Du triffst einen Drachen im Wald.');
    expect(validIds).toEqual([]);
  });

  it('mixes valid and invalid markers in one text', () => {
    const { text, validIds } = sanitizeMentionMarkers(
      '[[fidibus_der_drache|Fidibus]] gibt dir [[invented_item|einen Apfel]].',
      skeleton,
    );
    expect(validIds).toEqual(['fidibus_der_drache']);
    expect(text).toBe('[[fidibus_der_drache|Fidibus]] gibt dir einen Apfel.');
  });

  it('returns empty validIds when input has no markers', () => {
    const { text, validIds } = sanitizeMentionMarkers('Plain text.', skeleton);
    expect(text).toBe('Plain text.');
    expect(validIds).toEqual([]);
  });
});

describe('minigame markers', () => {
  describe('buildMinigameMarkerId', () => {
    it('composes ix marker id', () => {
      expect(buildMinigameMarkerId('ix', 'alte_truhe')).toBe('minigame:ix:alte_truhe');
    });

    it('composes self marker id', () => {
      expect(buildMinigameMarkerId('self', 'dare_leap')).toBe('minigame:self:dare_leap');
    });
  });

  describe('parseInlineMentions — minigame segments', () => {
    it('parses an ix minigame marker', () => {
      const result = parseInlineMentions(
        'Du atmest tief durch. [[minigame:ix:alte_truhe|🎲 Spiel starten]]',
      );
      const minigame = result.find((s) => s.kind === 'minigame');
      expect(minigame).toEqual({
        kind: 'minigame',
        contextType: 'ix',
        contextId: 'alte_truhe',
        text: '🎲 Spiel starten',
      });
    });

    it('parses a self minigame marker', () => {
      const result = parseInlineMentions('[[minigame:self:dare_leap|🎲 Los geht\'s]]');
      expect(result[0]).toEqual({
        kind: 'minigame',
        contextType: 'self',
        contextId: 'dare_leap',
        text: "🎲 Los geht's",
      });
    });

    it('falls back to plain text on unknown minigame type', () => {
      const result = parseInlineMentions(
        'Stuff [[minigame:beat:5|Combat]] more stuff.',
      );
      // Marker should be preserved as raw text (no fake entity-hotspot, no minigame-segment).
      expect(result.some((s) => s.kind === 'minigame')).toBe(false);
      expect(result.some((s) => s.kind === 'mention')).toBe(false);
      const recomposed = result.map((s) => s.text).join('');
      expect(recomposed).toBe('Stuff [[minigame:beat:5|Combat]] more stuff.');
    });

    it('falls back to plain text on empty minigame contextId', () => {
      const result = parseInlineMentions('Test [[minigame:ix:|Spiel]] end.');
      expect(result.some((s) => s.kind === 'minigame')).toBe(false);
      expect(result.some((s) => s.kind === 'mention')).toBe(false);
    });

    it('mixes entity and minigame markers in one text', () => {
      const result = parseInlineMentions(
        '[[fidibus|Fidibus]] zeigt: [[minigame:ix:truhe|🎲]] hier.',
      );
      const kinds = result.map((s) => s.kind);
      expect(kinds).toContain('mention');
      expect(kinds).toContain('minigame');
      expect(kinds).toContain('text');
    });
  });

  describe('stripMentionMarkers — handles minigame markers', () => {
    it('strips a minigame marker to its displayText', () => {
      expect(
        stripMentionMarkers('Vor [[minigame:ix:truhe|🎲 Spiel]] hinten.'),
      ).toBe('Vor 🎲 Spiel hinten.');
    });

    it('strips mixed entity + minigame markers', () => {
      expect(
        stripMentionMarkers('[[npc|Alex]] sagt: [[minigame:self:foo|los]].'),
      ).toBe('Alex sagt: los.');
    });
  });

  describe('sanitizeMentionMarkers — minigame markers', () => {
    const skeletonWithMinigame: AdventureSkeleton = {
      ...skeleton,
      locations: [
        {
          ...skeleton.locations[0],
          interactables: [
            {
              ...skeleton.locations[0].interactables[0],
              dare: {
                kind: 'minigame',
                minigame: { kind: 'lockbox-dial', difficulty: 'medium' },
                onSuccess: { narration: { de: '', en: '' }, events: [] },
                onPartial: { narration: { de: '', en: '' }, events: [] },
                onFail: { narration: { de: '', en: '' }, events: [] },
              },
            },
          ],
        },
      ],
      playerSelf: {
        ...skeleton.playerSelf,
        dares: [
          {
            id: 'inner_leap',
            kind: 'minigame',
            minigame: { kind: 'simon-says', difficulty: 'easy' },
            onSuccess: { narration: { de: '', en: '' }, events: [] },
            onPartial: { narration: { de: '', en: '' }, events: [] },
            onFail: { narration: { de: '', en: '' }, events: [] },
          },
        ],
      },
    };

    it('keeps a valid ix minigame marker', () => {
      const { text, validIds } = sanitizeMentionMarkers(
        'Du atmest tief durch. [[minigame:ix:geheimnisvolles_tagebuch|🎲 Spiel starten]]',
        skeletonWithMinigame,
      );
      expect(text).toContain('[[minigame:ix:geheimnisvolles_tagebuch|🎲 Spiel starten]]');
      // Minigame markers do not feed entity-discovery → not in validIds.
      expect(validIds).toEqual([]);
    });

    it('keeps a valid self minigame marker', () => {
      const { text } = sanitizeMentionMarkers(
        '[[minigame:self:inner_leap|🎲 Los geht\'s]]',
        skeletonWithMinigame,
      );
      expect(text).toContain('[[minigame:self:inner_leap|🎲 Los geht\'s]]');
    });

    it('strips markup for an unknown ix minigame context', () => {
      const { text } = sanitizeMentionMarkers(
        'Vor [[minigame:ix:ghost_interactable|🎲 Start]] hinten.',
        skeletonWithMinigame,
      );
      expect(text).toBe('Vor 🎲 Start hinten.');
    });

    it('strips markup for an unknown self minigame context', () => {
      const { text } = sanitizeMentionMarkers(
        '[[minigame:self:unknown_dare|🎲 X]]',
        skeletonWithMinigame,
      );
      expect(text).toBe('🎲 X');
    });

    it('strips markup for a malformed minigame type', () => {
      const { text } = sanitizeMentionMarkers(
        '[[minigame:beat:5|Combat]]',
        skeletonWithMinigame,
      );
      expect(text).toBe('Combat');
    });

    it('strips markup when interactable has dice dare (not minigame)', () => {
      // Top-level skeleton fixture has no dare on its interactable, so a
      // marker pointing to that id should strip (no minigame dare exists).
      const { text } = sanitizeMentionMarkers(
        '[[minigame:ix:geheimnisvolles_tagebuch|🎲 Start]]',
        skeleton, // base fixture — interactable has no dare
      );
      expect(text).toBe('🎲 Start');
    });
  });

  describe('extractMentionIds — excludes minigame markers', () => {
    it('omits minigame ids from result', () => {
      const ids = extractMentionIds(
        '[[fidibus|Fidibus]] [[minigame:ix:truhe|🎲]] [[item|Item]]',
      );
      expect(ids).toEqual(['fidibus', 'item']);
    });

    it('returns empty when only minigame markers are present', () => {
      const ids = extractMentionIds(
        '[[minigame:ix:foo|A]] und [[minigame:self:bar|B]]',
      );
      expect(ids).toEqual([]);
    });
  });
});

describe('regression guard — 2026-05-13 "alte Tagebuch"-Bug', () => {
  it('renders the LLM-natural form `"alte Tagebuch"` as clickable for skeleton id whose name is `"Altes Tagebuch"`', () => {
    // The original bug: skeleton.name.de = 'Altes Tagebuch' (strong
    // declension), LLM wrote 'das alte Tagebuch' (weak declension after
    // article), and `\bAltes Tagebuch\b/i` never matched. With inline
    // markers the LLM picks whatever declension reads naturally and the
    // word-form / display-text are guaranteed to agree.
    const llmText =
      'Fidibus zeigt auf das [[geheimnisvolles_tagebuch|alte Tagebuch]] auf dem Tisch.';

    const { text, validIds } = sanitizeMentionMarkers(llmText, skeleton);
    expect(validIds).toEqual(['geheimnisvolles_tagebuch']);

    const segments = parseInlineMentions(text);
    const mention = segments.find((s) => s.kind === 'mention');
    expect(mention).toBeDefined();
    expect(mention).toMatchObject({
      kind: 'mention',
      id: 'geheimnisvolles_tagebuch',
      text: 'alte Tagebuch',
    });
  });
});
