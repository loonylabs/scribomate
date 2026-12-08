/**
 * Live TTS Test Helper
 *
 * Provides configuration for integration tests that make real Google Cloud TTS calls.
 * Bypasses Supabase/cfg_models dependency by using the tts-middleware directly.
 *
 * Usage:
 * ```typescript
 * import {
 *   TEST_TTS_VOICE_DE,
 *   TEST_TTS_VOICE_EN,
 *   shouldRunLiveTTSTests,
 *   synthesizeTestAudio
 * } from '../helpers/live-tts-test-helper';
 *
 * if (shouldRunLiveTTSTests()) {
 *   const result = await synthesizeTestAudio('Hallo Welt!', TEST_TTS_VOICE_DE);
 *   expect(result.audio.length).toBeGreaterThan(0);
 * }
 * ```
 *
 * Prerequisites:
 * - GOOGLE_APPLICATION_CREDENTIALS must point to service account JSON
 * - GOOGLE_CLOUD_PROJECT should be set (or inferred from credentials)
 * - Set INTEGRATION_TEST_TTS=true to enable live TTS tests
 */

import * as fs from 'fs';
import * as path from 'path';

// =============================================================================
// Test Configuration
// =============================================================================

/**
 * Default German voice for tests (Neural2 - best value)
 */
export const TEST_TTS_VOICE_DE = 'de-DE-Neural2-G';

/**
 * Default English voice for tests
 */
export const TEST_TTS_VOICE_EN = 'en-US-Neural2-C';

/**
 * Premium German voice for quality tests (Studio - highest quality)
 */
export const TEST_TTS_VOICE_DE_PREMIUM = 'de-DE-Studio-C';

/**
 * Budget German voice for cost tests (Standard - cheapest)
 */
export const TEST_TTS_VOICE_DE_BUDGET = 'de-DE-Standard-G';

/**
 * Gemini-based voice for newest generation tests
 */
export const TEST_TTS_VOICE_DE_CHIRP = 'de-DE-Chirp3-HD-Aoede';

/**
 * EU Region (EU multi-region required for Chirp3-HD/Studio)
 */
export const TEST_TTS_REGION = 'eu';

/**
 * Test texts for different languages
 */
export const TEST_TEXTS = {
  de: 'Die warme Herbstsonne tauchte den Goldähren-Hof in ein flüssiges Gold.',
  en: 'The warm autumn sun bathed the Golden Grain Farm in liquid gold.',
  deLong: `Die warme Herbstsonne tauchte den Goldähren-Hof in ein flüssiges Gold, das fast so hell strahlte wie Tims Vorfreude. Der zehnjährige Junge saß auf dem moosigen Baumstumpf am Rande des Weizenfelds und beobachtete, wie sein Großvater mit langsamen, bedächtigen Schritten durch die hohen Halme wanderte.`,
};

// =============================================================================
// Environment Helpers
// =============================================================================

/**
 * Check if live TTS tests should run.
 * Requires INTEGRATION_TEST_TTS=true and valid Google credentials.
 */
export function shouldRunLiveTTSTests(): boolean {
  if (process.env.INTEGRATION_TEST_TTS !== 'true') {
    return false;
  }

  try {
    validateTTSEnvironment();
    return true;
  } catch (error) {
    console.warn('⚠️ Live TTS mode enabled but environment is not properly configured');
    console.warn(`   Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    return false;
  }
}

/**
 * Validate that the environment is set up for live TTS tests.
 * Throws if required environment variables are missing.
 */
export function validateTTSEnvironment(): void {
  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (!credentialsPath) {
    throw new Error(
      'Missing GOOGLE_APPLICATION_CREDENTIALS environment variable.\n' +
      'Set it to the path of your Google Cloud service account JSON file.'
    );
  }

  // Check if credentials file exists
  if (!fs.existsSync(credentialsPath)) {
    throw new Error(
      `Service account file not found: ${credentialsPath}\n` +
      'Make sure the path is correct and the file exists.'
    );
  }

  console.log(`\n✅ TTS Environment validated`);
  console.log(`   Credentials: ${credentialsPath}`);
  console.log(`   Project: ${process.env.GOOGLE_CLOUD_PROJECT || '(from credentials)'}`);
  console.log(`   Region: ${TEST_TTS_REGION}\n`);
}

// =============================================================================
// TTS Synthesis Helpers
// =============================================================================

/**
 * Result of a TTS synthesis operation
 */
export interface TTSSynthesisResult {
  audio: Buffer;
  durationMs: number;
  characters: number;
  voice: string;
  latencyMs: number;
}

/**
 * Synthesize audio using Google Cloud TTS directly.
 * Bypasses database/model config lookup.
 *
 * @param text - Text to synthesize
 * @param voiceId - Google Cloud TTS voice ID (e.g., 'de-DE-Neural2-G')
 * @param options - Optional settings (format, speed, region)
 */
export async function synthesizeTestAudio(
  text: string,
  voiceId: string = TEST_TTS_VOICE_DE,
  options?: {
    format?: 'mp3' | 'wav';
    speed?: number;
    region?: string;
  }
): Promise<TTSSynthesisResult> {
  // Dynamic import to avoid loading SDK if tests are skipped
  const { ttsService, TTSProvider } = await import('@loonylabs/tts-middleware');

  const startTime = Date.now();

  const response = await ttsService.synthesize({
    text,
    provider: TTSProvider.GOOGLE,
    voice: { id: voiceId },
    audio: {
      format: options?.format || 'mp3',
      speed: options?.speed || 1.0,
    },
    providerOptions: {
      region: options?.region || TEST_TTS_REGION,
    },
  });

  const latencyMs = Date.now() - startTime;

  return {
    audio: response.audio,
    durationMs: response.metadata.duration,
    characters: response.billing.characters,
    voice: voiceId,
    latencyMs,
  };
}

/**
 * Save audio to output directory for manual inspection.
 * Useful for debugging and quality checks.
 *
 * @param audio - Audio buffer
 * @param filename - Output filename (will be saved to tests/integration/output/)
 */
export function saveTestAudio(audio: Buffer, filename: string): string {
  const outputDir = path.join(__dirname, '../output');

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const outputPath = path.join(outputDir, filename);
  fs.writeFileSync(outputPath, audio);

  return outputPath;
}

// =============================================================================
// Logging Helpers
// =============================================================================

/**
 * Log test execution info for debugging
 */
export function logTTSTestStart(testName: string, voiceId: string): void {
  console.log(`\n🔊 LIVE TTS TEST: ${testName}`);
  console.log(`   Voice: ${voiceId}`);
  console.log(`   Region: ${TEST_TTS_REGION}`);
  console.log(`   Time: ${new Date().toISOString()}`);
}

/**
 * Log test result for debugging
 */
export function logTTSTestResult(result: TTSSynthesisResult): void {
  console.log(`\n📊 Result:`);
  console.log(`   Voice: ${result.voice}`);
  console.log(`   Characters: ${result.characters}`);
  console.log(`   Audio size: ${result.audio.length} bytes`);
  console.log(`   Duration: ${result.durationMs}ms`);
  console.log(`   Latency: ${result.latencyMs}ms`);
}
