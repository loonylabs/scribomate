import { describe, it, expect } from 'vitest';
import { buildDialogRequest } from '@/lib/services/tts/dialogTTS.service';
import type { VoiceAssignmentsV2 } from '@/lib/voice/types';

// ElevenLabs voice IDs (opaque) — names chosen to avoid the parser-prompt's
// worked examples (test data must not collide with prompt examples).
const NARRATOR_VOICE = 'JBFqnCBsd6RMkjVDRZzb';
const MIRA_VOICE = 'EXAVITQu4vr4xnSDxMaL';

function baseAssignments(): VoiceAssignmentsV2 {
  return {
    version: 2,
    contentHash: 'hash',
    updatedAt: '2026-05-31T00:00:00Z',
    speakers: [
      { speaker: 'Narrator', voice: NARRATOR_VOICE },
      { speaker: 'Mira', voice: MIRA_VOICE },
    ],
    segments: [
      {
        id: 's1',
        turns: [
          { id: 't1', speaker: 'Narrator', text: 'The morning was quiet.' },
          { id: 't2', speaker: 'Mira', text: 'Good morning.', suggestedTags: ['whispers'] },
        ],
      },
      {
        id: 's2',
        turns: [
          { id: 't3', speaker: 'Mira', text: 'Stop!', ttsText: '[shouting] Stop!' },
        ],
      },
    ],
  };
}

describe('buildDialogRequest (ElevenLabs Text-to-Dialogue)', () => {
  it('flattens all turns across segments into a single segment, in order', () => {
    const req = buildDialogRequest(baseAssignments(), 'en');
    expect(req.segments).toHaveLength(1);
    expect(req.segments[0].turns).toHaveLength(3);
    expect(req.segments[0].turns.map((t) => t.speaker)).toEqual(['Narrator', 'Mira', 'Mira']);
  });

  it('passes speakers verbatim with their voice ids (no alias sanitizing)', () => {
    const req = buildDialogRequest(baseAssignments(), 'en');
    expect(req.speakers).toEqual([
      { speaker: 'Narrator', voice: NARRATOR_VOICE },
      { speaker: 'Mira', voice: MIRA_VOICE },
    ]);
  });

  it('prefers ttsText; falls back to verbatim text with prepended suggestedTags', () => {
    const turns = buildDialogRequest(baseAssignments(), 'en').segments[0].turns;
    // t2 has no ttsText → fallback prepends the suggested tag
    expect(turns[1].text).toBe('[whispers] Good morning.');
    // t3 has ttsText → used verbatim
    expect(turns[2].text).toBe('[shouting] Stop!');
  });

  it('sets language_code + voice.languageCode to the ISO-639-1 locale (not de-DE)', () => {
    const de = buildDialogRequest(baseAssignments(), 'de');
    expect(de.providerOptions.language_code).toBe('de');
    expect(de.voice.languageCode).toBe('de');
    expect(buildDialogRequest(baseAssignments(), 'en').providerOptions.language_code).toBe('en');
  });

  it('uses the eleven_v3 model with a stability setting', () => {
    const req = buildDialogRequest(baseAssignments(), 'de');
    expect(req.providerOptions.model_id).toBe('eleven_v3');
    expect(typeof req.providerOptions.stability).toBe('number');
  });

  it('always requests MP3 format', () => {
    expect(buildDialogRequest(baseAssignments(), 'de').audio.format).toBe('mp3');
  });

  it('emits only speaker + text per turn (no id, no stylePrompt, no tags array)', () => {
    const turn = buildDialogRequest(baseAssignments(), 'en').segments[0].turns[0];
    expect(Object.keys(turn).sort()).toEqual(['speaker', 'text']);
  });

  it('drops phantom turns whose only content is quote glyphs (2026-05-12 LLM bug)', () => {
    const a = baseAssignments();
    a.segments.push({
      id: 's-phantom',
      turns: [{ id: 't-phantom', speaker: 'Narrator', text: '„\n\n„' }],
    });
    const req = buildDialogRequest(a, 'de');
    // The 3 real turns survive; the phantom quote-only turn is dropped.
    expect(req.segments[0].turns).toHaveLength(3);
    for (const turn of req.segments[0].turns) {
      expect(turn.text.replace(/[„""‚‛'«»\s]/gu, '').length).toBeGreaterThan(0);
    }
  });

  it('appends a fallback voice for a turn speaker missing from speakers[]', () => {
    const a = baseAssignments();
    a.segments.push({ id: 's3', turns: [{ id: 't4', speaker: 'Ghost', text: 'Boo.' }] });
    const req = buildDialogRequest(a, 'en');
    const ghost = req.speakers.find((s) => s.speaker === 'Ghost');
    expect(ghost).toBeDefined();
    // Defensive net uses the first speaker's voice as fallback.
    expect(ghost!.voice).toBe(NARRATOR_VOICE);
  });
});
