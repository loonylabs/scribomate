/**
 * Tests for TTSWrapperService
 *
 * Verifies provider resolution, option building, and Gemini voice extraction.
 * Focus on v0.10.0 migration: TTSProvider.GEMINI → TTSProvider.VERTEX_AI
 *
 * @since EU Model Enforcement Story 2
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

// Mock ttsService before importing the wrapper
const mockSynthesize = vi.fn();
vi.mock('@loonylabs/tts-middleware', () => ({
  TTSProvider: {
    AZURE: 'azure',
    EDENAI: 'edenai',
    OPENAI: 'openai',
    ELEVENLABS: 'elevenlabs',
    GOOGLE: 'google',
    DEEPGRAM: 'deepgram',
    FISH_AUDIO: 'fish-audio',
    INWORLD: 'inworld',
    VERTEX_AI: 'vertex-ai',
    CARTESIA: 'cartesia',
  },
  ttsService: { synthesize: (...args: unknown[]) => mockSynthesize(...args) },
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { TTSWrapperService } from '@/lib/services/tts/ttsWrapper.service';
import { GEMINI_TTS_MODEL } from '@/lib/voice/constants';

describe('TTSWrapperService', () => {
  let service: TTSWrapperService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new TTSWrapperService();
    mockSynthesize.mockResolvedValue({
      audio: Buffer.from('fake-audio'),
      metadata: { duration: 100, audioDuration: 200 },
      billing: { characters: 42 },
    });
  });

  describe('resolveProvider (via synthesize)', () => {
    test('should resolve gemini/ prefix to VERTEX_AI provider', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'gemini-de-kore-fairytale',
        modelName: 'gemini/tts-flash-kinderbuch',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'vertex-ai' })
      );
    });

    test('should resolve google/ prefix to GOOGLE provider', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'de-DE-Neural2-G',
        modelName: 'google/tts-neural2',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'google' })
      );
    });

    test('should resolve edenai/ prefix to EDENAI provider', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'test-voice',
        modelName: 'edenai/openai-tts',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'edenai' })
      );
    });

    test('should default to GOOGLE when no modelName given', async () => {
      await service.synthesize({ text: 'Hello', voice: 'de-DE-Neural2-G' });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'google' })
      );
    });

    test('should default to GOOGLE for unknown prefix', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'test',
        modelName: 'unknown/model',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'google' })
      );
    });

    test('should resolve azure/ prefix to AZURE provider', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'de-DE-Seraphina:DragonHDLatestNeural',
        modelName: 'azure/dragon-hd',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'azure' })
      );
    });

    test('should resolve cartesia/ prefix to CARTESIA provider', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'b7187e84-fe22-4344-ba4a-bc013fcb533e',
        modelName: 'cartesia/sonic',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'cartesia' })
      );
    });

    test('should resolve elevenlabs/ prefix to ELEVENLABS provider', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'JBFqnCBsd6RMkjVDRZzb',
        modelName: 'elevenlabs/v3',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'elevenlabs' })
      );
    });
  });

  describe('admin provider option passthrough (Azure / Cartesia / ElevenLabs)', () => {
    test('passes Cartesia providerOptions through verbatim', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'b7187e84-fe22-4344-ba4a-bc013fcb533e',
        modelName: 'cartesia/sonic',
        providerOptions: { model: 'sonic-3.5', sentencePauseMs: 300, paragraphPauseMs: 700 },
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          providerOptions: { model: 'sonic-3.5', sentencePauseMs: 300, paragraphPauseMs: 700 },
        })
      );
    });

    test('passes ElevenLabs model_id through verbatim', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'JBFqnCBsd6RMkjVDRZzb',
        modelName: 'elevenlabs/v3',
        providerOptions: { model_id: 'eleven_v3' },
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ providerOptions: { model_id: 'eleven_v3' } })
      );
    });

    test('passes Azure HD temperature through verbatim', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'de-DE-Seraphina:DragonHDLatestNeural',
        modelName: 'azure/dragon-hd',
        providerOptions: { temperature: 0.8 },
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ providerOptions: { temperature: 0.8 } })
      );
    });

    test('admin providers receive the voice id verbatim (no Gemini extraction)', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'de-DE-Seraphina:DragonHDLatestNeural',
        modelName: 'azure/dragon-hd',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ voice: { id: 'de-DE-Seraphina:DragonHDLatestNeural' } })
      );
    });

    test('empty providerOptions falls back to middleware defaults (empty object)', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'b7187e84-fe22-4344-ba4a-bc013fcb533e',
        modelName: 'cartesia/sonic',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ providerOptions: {} })
      );
    });
  });

  describe('Gemini single-voice path (GEMINI_TTS_MODEL)', () => {
    const synth = (extra: Record<string, unknown> = {}) =>
      service.synthesize({ text: 'Hallo Welt', voice: 'Kore', modelName: GEMINI_TTS_MODEL, ...extra });
    const sentOptions = () => mockSynthesize.mock.calls[0][0].providerOptions as Record<string, unknown>;

    test('runs on Vertex AI with the current model, pinned to the EU multi-region', async () => {
      await synth();
      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'vertex-ai', voice: { id: 'Kore' } })
      );
      expect(GEMINI_TTS_MODEL).toBe('gemini-3.8-flash-lite-tts');
      expect(sentOptions().model).toBe(GEMINI_TTS_MODEL);
      // Explicit, not left to VERTEX_AI_TTS_REGION / the middleware default (us-central1):
      // the EU residency promise must not depend on an env var someone can forget.
      expect(sentOptions().region).toBe('eu');
    });

    test('does not send temperature (Gemini 3.8 rejects it with INVALID_ARGUMENT)', async () => {
      await synth();
      expect(sentOptions()).not.toHaveProperty('temperature');
    });

    test('passes the style as stylePrompt without the legacy trailing colon', async () => {
      await synth({ geminiStylePrompt: 'Erzähle den folgenden Text als weibliche Vorleserin:' });
      expect(sentOptions().stylePrompt).toBe('Erzähle den folgenden Text als weibliche Vorleserin');
    });

    test('omits stylePrompt when none is given or it is blank', async () => {
      await synth({ geminiStylePrompt: '  :  ' });
      expect(sentOptions()).not.toHaveProperty('stylePrompt');
    });

    test('forwards the book language as a BCP-47 languageCode', async () => {
      await synth({ languageCode: 'de-DE' });
      expect(sentOptions().languageCode).toBe('de-DE');
    });

    test('Flash (admin) is sent as Flash, not rewritten to the default', async () => {
      await synth({ modelName: 'gemini-3.8-flash-tts' });
      expect(mockSynthesize.mock.calls[0][0].provider).toBe('vertex-ai');
      expect(sentOptions().model).toBe('gemini-3.8-flash-tts');
      expect(sentOptions().region).toBe('eu');
    });

    test('a retired 3.1 model name is NOT silently routed to Cloud TTS', async () => {
      await service.synthesize({ text: 'Hi', voice: 'Kore', modelName: 'gemini-3.1-flash-tts-preview' });
      expect(mockSynthesize.mock.calls[0][0].provider).toBe('vertex-ai');
      expect(mockSynthesize.mock.calls[0][0].providerOptions.model).toBe(GEMINI_TTS_MODEL);
    });
  });

  describe('buildProviderOptions (via synthesize)', () => {
    test('should NOT forward region to VERTEX_AI provider (Google Cloud TTS region incompatible)', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'gemini-de-kore-fairytale',
        modelName: 'gemini/tts-flash-kinderbuch',
        region: 'us',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          providerOptions: expect.not.objectContaining({ region: expect.anything() }),
        })
      );
    });

    test('should NOT include region in VERTEX_AI options even with default eu region', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'gemini-de-kore-fairytale',
        modelName: 'gemini/tts-flash-kinderbuch',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          providerOptions: expect.not.objectContaining({ region: expect.anything() }),
        })
      );
    });

    test('should include stylePrompt for VERTEX_AI provider', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'gemini-de-kore-fairytale',
        modelName: 'gemini/tts-flash-kinderbuch',
        geminiStylePrompt: 'Speak like a fairy tale narrator',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          providerOptions: expect.objectContaining({
            stylePrompt: 'Speak like a fairy tale narrator',
          }),
        })
      );
    });

    test('should default to gemini-2.5-flash-preview-tts model for VERTEX_AI', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'gemini-de-kore-fairytale',
        modelName: 'gemini/tts-flash-kinderbuch',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          providerOptions: expect.objectContaining({
            model: 'gemini-2.5-flash-preview-tts',
          }),
        })
      );
    });

    test('should use provided geminiModel for VERTEX_AI', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'gemini-de-kore-fairytale',
        modelName: 'gemini/tts-flash-kinderbuch',
        geminiModel: 'gemini-2.5-pro-preview-tts',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          providerOptions: expect.objectContaining({
            model: 'gemini-2.5-pro-preview-tts',
          }),
        })
      );
    });
  });

  describe('extractGeminiVoiceName (via synthesize)', () => {
    test('should extract and capitalize voice name from compound ID', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'gemini-de-kore-fairytale',
        modelName: 'gemini/tts-flash-kinderbuch',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ voice: { id: 'Kore' } })
      );
    });

    test('should handle non-compound voice ID as fallback', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'Kore',
        modelName: 'gemini/tts-flash-kinderbuch',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ voice: { id: 'Kore' } })
      );
    });

    test('should NOT extract voice name for non-VERTEX_AI providers', async () => {
      await service.synthesize({
        text: 'Hello',
        voice: 'de-DE-Neural2-G',
        modelName: 'google/tts-neural2',
      });

      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.objectContaining({ voice: { id: 'de-DE-Neural2-G' } })
      );
    });
  });
});
