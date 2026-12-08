/**
 * TTS Wrapper Service
 *
 * Provides a unified interface around the TTS middleware.
 * Maps model names to providers and builds provider-specific options.
 * Retry with exponential backoff is handled by tts-middleware internally.
 *
 * @since Audio/Export Refactoring v1.0
 */

import { ttsService, TTSProvider } from '@loonylabs/tts-middleware';
import { logger } from '@/lib/logging';
import { GEMINI_TTS_MODEL, GEMINI_TTS_REGION, RETIRED_GEMINI_TTS_MODELS, isGeminiTtsModel } from '@/lib/voice/constants';

/**
 * Detect the Gemini single-voice path. Reached via `synthesize()` (single
 * speaker); multi-voice dialog runs on ElevenLabs via `synthesizeDialog()`. The
 * wrapper must route to VERTEX_AI, use the bare voice name, and force the
 * requested Gemini 3.8 model (retired names → the default) (middleware defaults to 2.5 otherwise). Retired model names
 * count too — otherwise they would fall through to the Cloud TTS provider.
 */
function isGeminiSingleVoice(modelName?: string): boolean {
  return isGeminiTtsModel(modelName) || (!!modelName && RETIRED_GEMINI_TTS_MODELS.has(modelName));
}

/**
 * Style for Gemini 3.8: sent as `speechMetadata.style` (a direction, not text
 * that precedes the transcript). Presets and saved custom prompts were written
 * for the old prefix form ("Erzähle den folgenden Text als …:"), so drop the
 * trailing colon; blank → no style.
 */
function normalizeGeminiStyle(style?: string): string | undefined {
  const cleaned = style?.trim().replace(/[\s:]+$/, '').trim();
  return cleaned ? cleaned : undefined;
}

/**
 * The middleware `providerOptions` of the Gemini single-voice path. Exported so a test can
 * feed them to the REAL Vertex provider (the wrapper test mocks the middleware, which would
 * hide a wrong option name). No `temperature`: Gemini 3.8 rejects it (INVALID_ARGUMENT).
 */
export function buildGeminiSingleVoiceOptions(opts: {
  modelName?: string;
  stylePrompt?: string;
  languageCode?: string;
}): Record<string, unknown> {
  const stylePrompt = normalizeGeminiStyle(opts.stylePrompt);
  return {
    model: isGeminiTtsModel(opts.modelName) ? opts.modelName : GEMINI_TTS_MODEL,
    region: GEMINI_TTS_REGION,
    ...(opts.languageCode ? { languageCode: opts.languageCode } : {}),
    ...(stylePrompt ? { stylePrompt } : {}),
  };
}

/**
 * TTS request parameters
 */
export interface TTSRequest {
  /** Text to synthesize */
  text: string;
  /** Voice ID (e.g., 'de-DE-Neural2-G' for Google, 'nova' for OpenAI via EdenAI, UUID for Fish Audio, 'Ashley' for Inworld, 'gemini-de-kore-fairytale' for Gemini) */
  voice: string;
  /** Audio format (default: 'mp3') */
  format?: 'mp3' | 'wav';
  /** Speech speed (default: 1.0) */
  speed?: number;
  /** TTS region (default: 'eu', EU processing) - only used for Google provider */
  region?: 'eu' | 'us';
  /** Model name from cfg_models (e.g., 'google/tts-chirp3', 'edenai/openai-tts', 'gemini/tts-flash-kinderbuch') */
  modelName?: string;
  /** EdenAI sub-provider (e.g., 'openai', 'elevenlabs') - extracted from DB capabilities */
  edenaiProvider?: string;
  /** EdenAI voice settings (e.g., { "openai": "de_nova" }) */
  edenaiSettings?: Record<string, string>;
  /** EdenAI voice_id for specific voice selection (e.g., 'Aria' for ElevenLabs) */
  edenaiVoiceId?: string;
  /** Fish Audio model (e.g., 's1') - extracted from DB capabilities */
  fishAudioModel?: string;
  /** Inworld model ID (e.g., 'inworld-tts-1.5-max', 'inworld-tts-1.5-mini') - extracted from DB capabilities */
  inworldModelId?: 'inworld-tts-1.5-max' | 'inworld-tts-1.5-mini';
  /** Gemini style prompt for styled narration - extracted from DB capabilities.geminiStylePrompt */
  geminiStylePrompt?: string;
  /** Gemini model ID (e.g., 'gemini-2.5-flash-preview-tts') - extracted from DB capabilities.geminiModel */
  geminiModel?: string;
  /** BCP-47 language of the text (e.g. 'de-DE'); sent explicitly on the Gemini single-voice path */
  languageCode?: string;
  /**
   * Generic provider-options passthrough for Azure (Dragon HD), Cartesia and
   * ElevenLabs. Mirrors the middleware's per-provider `providerOptions` shape
   * 1:1 and is stored verbatim in `cfg_models.capabilities.providerOptions`
   * (e.g. Cartesia `{ model:'sonic-3.5', language:'de', sentencePauseMs:300 }`,
   * ElevenLabs `{ model_id:'eleven_v3', language_code:'de' }`, Azure HD
   * `{ temperature:0.8 }`). Kept generic so adding a provider needs no new
   * typed field here — the cfg_models row carries the options.
   */
  providerOptions?: Record<string, unknown>;
}

/**
 * TTS result with metadata
 */
export interface TTSResult {
  /** Audio buffer */
  buffer: Buffer;
  /** API response time in milliseconds (legacy) */
  durationMs: number;
  /** Audio playback duration in milliseconds */
  audioDurationMs: number;
  /** Character count (for billing) */
  characterCount: number;
}

/**
 * TTS Wrapper Service Class
 *
 * Provides TTS synthesis with provider resolution and option mapping.
 * Retry logic is delegated to tts-middleware via `retry: true`.
 */
export class TTSWrapperService {
  /**
   * Synthesize text to audio
   *
   * @param request - TTS request parameters
   * @returns TTS result with audio buffer and metadata
   */
  async synthesize(request: TTSRequest): Promise<TTSResult> {
    const { text, voice, format = 'mp3', speed = 1.0, region = 'eu', modelName, edenaiProvider, edenaiSettings, edenaiVoiceId, fishAudioModel, inworldModelId, geminiStylePrompt, geminiModel, languageCode, providerOptions: rawProviderOptions } = request;

    // Gemini single-voice path: force VERTEX_AI + bare voice name + current model.
    // This bypasses the legacy compound-ID extractor (extractGeminiVoiceName)
    // because the new selector hands us already-bare names like 'Aoede'.
    // No `temperature`: Gemini 3.8 rejects it (INVALID_ARGUMENT).
    if (isGeminiSingleVoice(modelName)) {
      const response = await ttsService.synthesize({
        text,
        provider: TTSProvider.VERTEX_AI,
        voice: { id: voice },
        audio: { speed, format },
        providerOptions: buildGeminiSingleVoiceOptions({ modelName, stylePrompt: geminiStylePrompt, languageCode }),
        retry: true,
      });
      return {
        buffer: response.audio,
        durationMs: response.metadata.duration,
        audioDurationMs: response.metadata.audioDuration ?? response.metadata.duration,
        characterCount: response.billing.characters,
      };
    }

    const provider = this.resolveProvider(modelName);
    const providerOptions = this.buildProviderOptions(provider, {
      region, edenaiProvider, edenaiSettings, edenaiVoiceId, fishAudioModel, inworldModelId, geminiStylePrompt, geminiModel,
      rawProviderOptions,
    });

    // For Vertex AI TTS (Gemini voices), extract real voice name from compound ID (e.g., 'gemini-de-kore-fairytale' → 'Kore')
    const resolvedVoice = provider === TTSProvider.VERTEX_AI
      ? this.extractGeminiVoiceName(voice)
      : voice;

    const response = await ttsService.synthesize({
      text,
      provider,
      voice: { id: resolvedVoice },
      audio: { speed, format },
      providerOptions,
      retry: true,
    });

    return {
      buffer: response.audio,
      durationMs: response.metadata.duration,
      audioDurationMs: response.metadata.audioDuration ?? response.metadata.duration,
      characterCount: response.billing.characters,
    };
  }

  /**
   * Synthesize multiple texts in sequence
   *
   * Processes texts sequentially to respect rate limits.
   * Supports partial success - returns successful results and tracks failures.
   *
   * @param requests - Array of TTS requests
   * @returns Array of results (successful) and failures
   */
  async synthesizeBatch(requests: TTSRequest[]): Promise<{
    results: TTSResult[];
    failures: Array<{ index: number; error: string }>;
  }> {
    const results: TTSResult[] = [];
    const failures: Array<{ index: number; error: string }> = [];

    for (let i = 0; i < requests.length; i++) {
      try {
        const result = await this.synthesize(requests[i]);
        results.push(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push({ index: i, error: message });
        logger.error(`Batch item ${i} failed`, { context: 'TTSWrapper', error: message });
      }
    }

    return { results, failures };
  }

  /**
   * Resolve TTSProvider from model name prefix
   *
   * @param modelName - Model name from cfg_models (e.g., 'google/tts-chirp3', 'edenai/openai-tts')
   * @returns TTSProvider enum value (defaults to GOOGLE for backwards compatibility)
   */
  private resolveProvider(modelName?: string): TTSProvider {
    if (!modelName) return TTSProvider.GOOGLE;

    const prefix = modelName.split('/')[0];
    switch (prefix) {
      case 'edenai': return TTSProvider.EDENAI;
      case 'google': return TTSProvider.GOOGLE;
      case 'azure': return TTSProvider.AZURE;
      case 'openai': return TTSProvider.OPENAI;
      case 'elevenlabs': return TTSProvider.ELEVENLABS;
      case 'deepgram': return TTSProvider.DEEPGRAM;
      case 'fish-audio': return TTSProvider.FISH_AUDIO;
      case 'inworld': return TTSProvider.INWORLD;
      case 'gemini': return TTSProvider.VERTEX_AI;
      case 'cartesia': return TTSProvider.CARTESIA;
      default: return TTSProvider.GOOGLE;
    }
  }

  /**
   * Build provider-specific options based on resolved provider
   */
  private buildProviderOptions(
    provider: TTSProvider,
    opts: {
      region?: string;
      edenaiProvider?: string;
      edenaiSettings?: Record<string, string>;
      edenaiVoiceId?: string;
      fishAudioModel?: string;
      inworldModelId?: 'inworld-tts-1.5-max' | 'inworld-tts-1.5-mini';
      geminiStylePrompt?: string;
      geminiModel?: string;
      rawProviderOptions?: Record<string, unknown>;
    }
  ): Record<string, unknown> {
    switch (provider) {
      // Azure (Dragon HD/Omni), Cartesia and ElevenLabs all carry their
      // middleware providerOptions verbatim in cfg_models.capabilities. The
      // shape already matches the middleware contract 1:1, so we pass it
      // straight through (empty object when absent → middleware defaults).
      case TTSProvider.AZURE:
      case TTSProvider.CARTESIA:
      case TTSProvider.ELEVENLABS:
        return { ...(opts.rawProviderOptions ?? {}) };
      case TTSProvider.EDENAI:
        return {
          ...(opts.edenaiProvider ? { provider: opts.edenaiProvider } : {}),
          ...(opts.edenaiSettings ? { settings: opts.edenaiSettings } : {}),
          ...(opts.edenaiVoiceId ? { voice_id: opts.edenaiVoiceId } : {}),
        };
      case TTSProvider.FISH_AUDIO:
        return {
          model: opts.fishAudioModel || 's1',
        };
      case TTSProvider.INWORLD:
        return {
          modelId: opts.inworldModelId || 'inworld-tts-1.5-max',
        };
      case TTSProvider.VERTEX_AI:
        return {
          model: opts.geminiModel || 'gemini-2.5-flash-preview-tts',
          ...(opts.geminiStylePrompt ? { stylePrompt: opts.geminiStylePrompt } : {}),
          // region is intentionally NOT forwarded: opts.region is a Google Cloud TTS concept ('eu'/'us')
          // and is incompatible with Vertex AI region naming (e.g. 'us-central1', 'europe-west1').
          // Legacy (non-Gemini-single-voice) Vertex path only: uses VERTEX_AI_TTS_REGION or the
          // middleware default. The Gemini single-voice path pins its region in code (GEMINI_TTS_REGION).
        };
      default:
        return { region: opts.region };
    }
  }

  /**
   * Extract real Gemini voice name from compound voice ID.
   * Compound format: gemini-{lang}-{voicetag}-{style}
   * Example: 'gemini-de-kore-fairytale' → 'Kore'
   *
   * Voice names are case-sensitive in the Gemini API (e.g., 'Kore', not 'kore').
   * All current Gemini voice names use initial capitalization.
   */
  private extractGeminiVoiceName(compoundId: string): string {
    const parts = compoundId.split('-');
    if (parts.length >= 3 && parts[0] === 'gemini') {
      // Third segment is the voice tag in lowercase → capitalize first letter
      const tag = parts[2];
      return tag.charAt(0).toUpperCase() + tag.slice(1);
    }
    // Fallback: return as-is (might already be a real voice name)
    return compoundId;
  }
}

// Export singleton instance
export const ttsWrapperService = new TTSWrapperService();
