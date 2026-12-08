/**
 * Google Cloud TTS Integration Tests
 *
 * Tests the native Google Cloud TTS integration for Scribomate.
 * Makes real API calls to Google Cloud TTS with EU multi-region endpoint for DSGVO.
 *
 * Prerequisites:
 * - GOOGLE_APPLICATION_CREDENTIALS must point to service account JSON
 * - GOOGLE_CLOUD_PROJECT should be set
 * - Set INTEGRATION_TEST_TTS=true to run these tests
 *
 * Run:
 *   INTEGRATION_TEST_TTS=true npx vitest run tests/integration/usecases/google-tts.integration.test.ts
 *
 * @since Native Google TTS Migration (Jan 2026)
 */

import { describe, it, expect, beforeAll } from 'vitest';
import {
  shouldRunLiveTTSTests,
  validateTTSEnvironment,
  synthesizeTestAudio,
  saveTestAudio,
  logTTSTestStart,
  logTTSTestResult,
  TEST_TTS_VOICE_DE,
  TEST_TTS_VOICE_EN,
  TEST_TTS_VOICE_DE_PREMIUM,
  TEST_TTS_VOICE_DE_BUDGET,
  TEST_TTS_VOICE_DE_CHIRP,
  TEST_TTS_REGION,
  TEST_TEXTS,
} from '../helpers/live-tts-test-helper';

// Skip all tests if TTS integration is not enabled
const runTests = shouldRunLiveTTSTests();

describe.skipIf(!runTests)('Google Cloud TTS Integration', () => {
  beforeAll(() => {
    validateTTSEnvironment();
    console.log('\n' + '='.repeat(60));
    console.log('Google Cloud TTS Integration Tests');
    console.log('='.repeat(60));
  });

  // ===========================================================================
  // Basic Smoke Tests
  // ===========================================================================

  describe('Smoke Tests', () => {
    it('should synthesize German text with Neural2 voice', async () => {
      logTTSTestStart('German Neural2', TEST_TTS_VOICE_DE);

      const result = await synthesizeTestAudio(
        TEST_TEXTS.de,
        TEST_TTS_VOICE_DE
      );

      logTTSTestResult(result);

      // Assertions
      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(1000); // At least 1KB
      expect(result.characters).toBe(TEST_TEXTS.de.length);
      expect(result.voice).toBe(TEST_TTS_VOICE_DE);
      expect(result.durationMs).toBeGreaterThan(0);

      // Save for manual inspection
      saveTestAudio(result.audio, 'smoke-de-neural2.mp3');
    }, 30000);

    it('should synthesize English text with Neural2 voice', async () => {
      logTTSTestStart('English Neural2', TEST_TTS_VOICE_EN);

      const result = await synthesizeTestAudio(
        TEST_TEXTS.en,
        TEST_TTS_VOICE_EN
      );

      logTTSTestResult(result);

      // Assertions
      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(1000);
      expect(result.characters).toBe(TEST_TEXTS.en.length);
      expect(result.voice).toBe(TEST_TTS_VOICE_EN);

      saveTestAudio(result.audio, 'smoke-en-neural2.mp3');
    }, 30000);
  });

  // ===========================================================================
  // Voice Quality Tiers
  // ===========================================================================

  describe('Voice Quality Tiers', () => {
    it('should synthesize with Premium Studio voice', async () => {
      logTTSTestStart('German Studio (Premium)', TEST_TTS_VOICE_DE_PREMIUM);

      const result = await synthesizeTestAudio(
        TEST_TEXTS.de,
        TEST_TTS_VOICE_DE_PREMIUM
      );

      logTTSTestResult(result);

      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(1000);
      expect(result.voice).toBe(TEST_TTS_VOICE_DE_PREMIUM);

      saveTestAudio(result.audio, 'quality-de-studio.mp3');
    }, 30000);

    it('should synthesize with Budget Standard voice', async () => {
      logTTSTestStart('German Standard (Budget)', TEST_TTS_VOICE_DE_BUDGET);

      const result = await synthesizeTestAudio(
        TEST_TEXTS.de,
        TEST_TTS_VOICE_DE_BUDGET
      );

      logTTSTestResult(result);

      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(1000);
      expect(result.voice).toBe(TEST_TTS_VOICE_DE_BUDGET);

      saveTestAudio(result.audio, 'quality-de-standard.mp3');
    }, 30000);

    it('should synthesize with Chirp3-HD voice (Gemini-based)', async () => {
      logTTSTestStart('German Chirp3-HD (Gemini)', TEST_TTS_VOICE_DE_CHIRP);

      const result = await synthesizeTestAudio(
        TEST_TEXTS.de,
        TEST_TTS_VOICE_DE_CHIRP
      );

      logTTSTestResult(result);

      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(1000);
      expect(result.voice).toBe(TEST_TTS_VOICE_DE_CHIRP);

      saveTestAudio(result.audio, 'quality-de-chirp3.mp3');
    }, 30000);
  });

  // ===========================================================================
  // Audio Configuration
  // ===========================================================================

  describe('Audio Configuration', () => {
    it('should synthesize with WAV format', async () => {
      logTTSTestStart('WAV Format Test', TEST_TTS_VOICE_DE);

      const result = await synthesizeTestAudio(
        TEST_TEXTS.de,
        TEST_TTS_VOICE_DE,
        { format: 'wav' }
      );

      logTTSTestResult(result);

      expect(result.audio).toBeInstanceOf(Buffer);
      // WAV files are larger than MP3
      expect(result.audio.length).toBeGreaterThan(5000);

      saveTestAudio(result.audio, 'config-de-wav.wav');
    }, 30000);

    it('should synthesize with slow speed (0.8x)', async () => {
      logTTSTestStart('Slow Speed (0.8x)', TEST_TTS_VOICE_DE);

      const result = await synthesizeTestAudio(
        TEST_TEXTS.de,
        TEST_TTS_VOICE_DE,
        { speed: 0.8 }
      );

      logTTSTestResult(result);

      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(1000);

      saveTestAudio(result.audio, 'config-de-slow.mp3');
    }, 30000);

    it('should synthesize with fast speed (1.25x)', async () => {
      logTTSTestStart('Fast Speed (1.25x)', TEST_TTS_VOICE_DE);

      const result = await synthesizeTestAudio(
        TEST_TEXTS.de,
        TEST_TTS_VOICE_DE,
        { speed: 1.25 }
      );

      logTTSTestResult(result);

      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(1000);

      saveTestAudio(result.audio, 'config-de-fast.mp3');
    }, 30000);
  });

  // ===========================================================================
  // EU Region
  // ===========================================================================

  describe('EU region', () => {
    it('should use EU multi-region endpoint for DSGVO', async () => {
      logTTSTestStart('EU Region Test', TEST_TTS_VOICE_DE);

      const result = await synthesizeTestAudio(
        'Dieser Test verwendet den EU-Endpunkt.',
        TEST_TTS_VOICE_DE,
        { region: 'eu' }
      );

      logTTSTestResult(result);

      // The test passes if no error is thrown - region is validated by the SDK
      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(1000);

      saveTestAudio(result.audio, 'dsgvo-eu-region.mp3');
    }, 30000);

    it('should use EU multi-region endpoint', async () => {
      logTTSTestStart('EU Multi-Region Test', TEST_TTS_VOICE_DE);

      const result = await synthesizeTestAudio(
        'Test mit EU Multi-Region Endpunkt.',
        TEST_TTS_VOICE_DE,
        { region: 'eu' }
      );

      logTTSTestResult(result);

      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(1000);

      saveTestAudio(result.audio, 'dsgvo-eu.mp3');
    }, 30000);
  });

  // ===========================================================================
  // Longer Content (Simulates Book Sections)
  // ===========================================================================

  describe('Book Section Simulation', () => {
    it('should synthesize longer German text (book section)', async () => {
      logTTSTestStart('Long German Text', TEST_TTS_VOICE_DE);

      const result = await synthesizeTestAudio(
        TEST_TEXTS.deLong,
        TEST_TTS_VOICE_DE
      );

      logTTSTestResult(result);

      // Longer text should produce larger audio
      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(5000);
      expect(result.characters).toBe(TEST_TEXTS.deLong.length);
      // Audio duration should be > 0 (API returns estimated duration in metadata)
      expect(result.durationMs).toBeGreaterThan(0);

      saveTestAudio(result.audio, 'book-section-de.mp3');
    }, 60000); // Longer timeout for longer text
  });

  // ===========================================================================
  // Error Handling
  // ===========================================================================

  describe('Error Handling', () => {
    it('should handle invalid voice ID gracefully', async () => {
      logTTSTestStart('Invalid Voice Test', 'invalid-voice-id');

      await expect(
        synthesizeTestAudio('Test', 'invalid-voice-id')
      ).rejects.toThrow();
    }, 30000);

    it('should handle empty text', async () => {
      logTTSTestStart('Empty Text Test', TEST_TTS_VOICE_DE);

      // Google TTS should reject empty text
      await expect(
        synthesizeTestAudio('', TEST_TTS_VOICE_DE)
      ).rejects.toThrow();
    }, 30000);
  });
});

// ===========================================================================
// Skipped Message (when not running live tests)
// ===========================================================================

describe.skipIf(runTests)('Google Cloud TTS Integration (Skipped)', () => {
  it('should be skipped when INTEGRATION_TEST_TTS is not set', () => {
    console.log('\n⏭️  TTS Integration tests skipped.');
    console.log('   To run live TTS tests, set INTEGRATION_TEST_TTS=true');
    console.log('   Example: INTEGRATION_TEST_TTS=true npm run test:integration\n');
    expect(true).toBe(true);
  });
});
