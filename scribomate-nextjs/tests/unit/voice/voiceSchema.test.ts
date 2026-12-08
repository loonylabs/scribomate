import { describe, it, expect } from 'vitest';
import {
  voiceAssignmentsV2Schema,
  bookVoiceConfigSchema,
  parseDialogLLMResultSchema,
} from '@/lib/api/schemas/voice.schema';

// Voice ids are now provider-agnostic open strings (ElevenLabs ids or legacy
// Gemini bare names) — not a closed catalog enum.
const NARRATOR_VOICE = 'JBFqnCBsd6RMkjVDRZzb';

describe('voiceAssignmentsV2Schema', () => {
  const valid = {
    version: 2,
    contentHash: 'abc',
    updatedAt: '2026-05-31T00:00:00Z',
    speakers: [{ speaker: 'Narrator', voice: NARRATOR_VOICE }],
    segments: [{
      id: 's1',
      turns: [{ id: 't1', speaker: 'Narrator', text: 'Hello.', ttsText: '[warmly] Hello.', suggestedTags: ['warmly'] }],
    }],
  };

  it('accepts valid V2 structure', () => {
    expect(() => voiceAssignmentsV2Schema.parse(valid)).not.toThrow();
  });

  it('rejects version !== 2', () => {
    expect(() => voiceAssignmentsV2Schema.parse({ ...valid, version: 1 })).toThrow();
  });

  it('rejects empty voice id', () => {
    expect(() => voiceAssignmentsV2Schema.parse({
      ...valid,
      speakers: [{ speaker: 'X', voice: '' }],
    })).toThrow();
  });

  it('rejects empty segments[]', () => {
    expect(() => voiceAssignmentsV2Schema.parse({ ...valid, segments: [] })).toThrow();
  });

  it('rejects turn with empty text', () => {
    expect(() => voiceAssignmentsV2Schema.parse({
      ...valid,
      segments: [{ id: 's1', turns: [{ id: 't1', speaker: 'Narrator', text: '' }] }],
    })).toThrow();
  });

  it('accepts a vestigial stylePrompt when present (≤3800), rejects empty', () => {
    expect(() => voiceAssignmentsV2Schema.parse({
      ...valid,
      segments: [{ ...valid.segments[0], stylePrompt: 'legacy' }],
    })).not.toThrow();
    expect(() => voiceAssignmentsV2Schema.parse({
      ...valid,
      segments: [{ ...valid.segments[0], stylePrompt: '' }],
    })).toThrow();
  });

  it('accepts speaker with optional resolver source (R67)', () => {
    expect(() => voiceAssignmentsV2Schema.parse({
      ...valid,
      speakers: [
        { speaker: 'Narrator', voice: NARRATOR_VOICE, source: 'narrator' },
        { speaker: 'Anna', voice: 'EXAVITQu4vr4xnSDxMaL', source: 'entity' },
        { speaker: 'Tom', voice: 'nPczCjzI2devNBz1zQrb', source: 'adhoc' },
      ],
    })).not.toThrow();
  });

  it('rejects invalid resolver source value', () => {
    expect(() => voiceAssignmentsV2Schema.parse({
      ...valid,
      speakers: [{ speaker: 'Narrator', voice: NARRATOR_VOICE, source: 'bogus' }],
    })).toThrow();
  });
});

describe('bookVoiceConfigSchema', () => {
  it('accepts minimal valid config', () => {
    expect(() => bookVoiceConfigSchema.parse({
      narrator: { voiceName: NARRATOR_VOICE },
      adhocSpeakers: [],
      updatedAt: '2026-05-31T00:00:00Z',
    })).not.toThrow();
  });

  it('accepts adhocSpeakers entries', () => {
    expect(() => bookVoiceConfigSchema.parse({
      narrator: { voiceName: NARRATOR_VOICE },
      adhocSpeakers: [
        { name: 'Tom', voiceName: 'nPczCjzI2devNBz1zQrb' },
        { name: 'Maria', voiceName: 'EXAVITQu4vr4xnSDxMaL' },
      ],
      updatedAt: '2026-05-31T00:00:00Z',
    })).not.toThrow();
  });

  it('rejects empty narrator voice id', () => {
    expect(() => bookVoiceConfigSchema.parse({
      narrator: { voiceName: '' },
      adhocSpeakers: [],
      updatedAt: '2026-05-31T00:00:00Z',
    })).toThrow();
  });
});

describe('parseDialogLLMResultSchema', () => {
  // ElevenLabs v3: each segment is { turns: [...] }; turns carry optional
  // ttsText (verbatim + inline tags) + an open suggestedTags badge list.
  it('accepts valid parser output (turns with ttsText + tags)', () => {
    const result = parseDialogLLMResultSchema.parse({
      speakers: [{ speaker: 'Narrator', isKnownEntity: false }],
      segments: [{
        turns: [{ speaker: 'Narrator', text: 'Hello.', ttsText: '[warmly] Hello.', suggestedTags: ['warmly'] }],
      }],
    });
    expect(result.speakers[0].speaker).toBe('Narrator');
    expect(result.segments[0].turns[0].ttsText).toBe('[warmly] Hello.');
  });

  it('defaults suggestedTags to [] and tolerates a missing ttsText', () => {
    const result = parseDialogLLMResultSchema.parse({
      speakers: [{ speaker: 'N' }],
      segments: [{ turns: [{ speaker: 'N', text: 'Hi' }] }],
    });
    expect(result.segments[0].turns[0].suggestedTags).toEqual([]);
    expect(result.segments[0].turns[0].ttsText).toBeUndefined();
  });

  it('rejects an empty-string audio tag', () => {
    expect(() => parseDialogLLMResultSchema.parse({
      speakers: [{ speaker: 'N' }],
      segments: [{ turns: [{ speaker: 'N', text: 'Hi', suggestedTags: [''] }] }],
    })).toThrow();
  });

  it('rejects empty segments[]', () => {
    expect(() => parseDialogLLMResultSchema.parse({
      speakers: [{ speaker: 'N' }],
      segments: [],
    })).toThrow();
  });
});
