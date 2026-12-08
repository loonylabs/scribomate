/**
 * TTA (Text-to-Audio) Service
 *
 * Singleton wrapper around @loonylabs/tta-middleware.
 * Initializes ElevenLabs provider from environment variables.
 * Used by admin audio asset generation routes only.
 */

import {
  TTAService,
  ElevenLabsTTAProvider,
  type TTARequest,
  type TTAResponse,
  TTAProvider,
} from '@loonylabs/tta-middleware';

let ttaService: TTAService | null = null;

/**
 * Get the TTA service singleton.
 * Lazily initializes on first call.
 *
 * @throws Error if ELEVENLABS_API_KEY is not configured
 */
export function getTTAService(): TTAService {
  if (ttaService) return ttaService;

  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    throw new Error(
      'ELEVENLABS_API_KEY is not configured. Required for audio asset generation.'
    );
  }

  ttaService = new TTAService();
  ttaService.registerProvider(
    new ElevenLabsTTAProvider({ apiKey })
  );
  ttaService.setDefaultProvider(TTAProvider.ELEVENLABS);

  console.log('[TTAService] Initialized with ElevenLabs provider');
  return ttaService;
}

export type { TTARequest, TTAResponse };
export { TTAProvider };
