/**
 * The wrapper's options, fed to the REAL Vertex provider of the installed middleware.
 * ttsWrapper.service.test.ts mocks the middleware, so it only proves what the wrapper
 * sends — not that the installed middleware understands those option names. Here only the
 * network (fetch) and Google auth are faked.
 */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/logging', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { VertexAITTSProvider } from '@loonylabs/tts-middleware';
import { buildGeminiSingleVoiceOptions } from '@/lib/services/tts/ttsWrapper.service';
import { GEMINI_TTS_MODEL } from '@/lib/voice/constants';

/** 24 kHz mono 16-bit WAV with 8 bytes of PCM. */
function wavResponse() {
  const pcm = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0);
  fmt.writeUInt16LE(1, 2);
  fmt.writeUInt32LE(24000, 4);
  fmt.writeUInt32LE(48000, 8);
  fmt.writeUInt16LE(2, 12);
  fmt.writeUInt16LE(16, 14);
  const chunk = (id: string, body: Buffer) => {
    const h = Buffer.alloc(8);
    h.write(id, 0, 'latin1');
    h.writeUInt32LE(body.length, 4);
    return Buffer.concat([h, body]);
  };
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(4 + 8 + 16 + 8 + pcm.length, 4);
  head.write('WAVE', 8, 'latin1');
  const wav = Buffer.concat([head, chunk('fmt ', fmt), chunk('data', pcm)]);
  return {
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } }] } }],
    }),
  };
}

describe('wrapper options → installed middleware (real Vertex provider, fake network)', () => {
  const fetchMock = vi.fn();
  const savedRegionEnv = process.env.VERTEX_AI_TTS_REGION;
  afterEach(() => {
    if (savedRegionEnv === undefined) delete process.env.VERTEX_AI_TTS_REGION;
    else process.env.VERTEX_AI_TTS_REGION = savedRegionEnv;
  });
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockResolvedValue(wavResponse());
    vi.stubGlobal('fetch', fetchMock);
    // Must NOT win over the wrapper's explicit region (the middleware default is us-central1).
    process.env.VERTEX_AI_TTS_REGION = 'us-central1';
  });

  const run = async (style?: string) => {
    const provider = new VertexAITTSProvider({ keyFilename: 'k.json', projectId: 'proj' });
    // The middleware sits in node_modules (externalised by vitest), so vi.mock cannot reach its
    // own import of google-auth-library; hand it a ready auth client instead of a key file.
    (provider as unknown as { authClient: unknown }).authClient = {
      getAccessToken: async () => ({ token: 'test-token' }),
    };
    await provider.synthesize('Hallo Welt', 'Kore', {
      text: 'Hallo Welt',
      voice: { id: 'Kore' },
      audio: { format: 'wav' },
      providerOptions: buildGeminiSingleVoiceOptions({ stylePrompt: style, languageCode: 'de-DE' }),
    } as never);
    const [url, init] = fetchMock.mock.calls[0];
    return { url: url as string, body: JSON.parse((init as { body: string }).body) };
  };

  test('goes to the EU multi-region host and location, not to the env/default region', async () => {
    const { url } = await run();
    expect(url).toBe(
      `https://aiplatform.eu.rep.googleapis.com/v1/projects/proj/locations/eu/publishers/google/models/${GEMINI_TTS_MODEL}:generateContent`,
    );
  });

  test('request body: style in speechMetadata (colon stripped), voice and language set, no temperature', async () => {
    const { body } = await run('Erzähle warm:');
    expect(body.contents[0].parts).toEqual([{ text: 'Hallo Welt', speechMetadata: { style: 'Erzähle warm' } }]);
    expect(body.generationConfig.speechConfig).toEqual({ languageCode: 'de-DE', voiceConfig: { voice: 'Kore' } });
    expect(body.generationConfig).not.toHaveProperty('temperature');
  });

  test('without a style the transcript is sent bare (nothing prepended)', async () => {
    const { body } = await run();
    expect(body.contents[0].parts).toEqual([{ text: 'Hallo Welt' }]);
  });
});
