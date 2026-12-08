// @vitest-environment jsdom
/**
 * TTSSelectionContext Tests
 *
 * Covers the localStorage-load path with the legacy-model filter that was
 * added when the default TTS model was migrated to Gemini (3.1, now 3.8).
 * Pre-Gemini values (`google/tts-neural2`) sit in user storage but no longer
 * carry voices in cfg_models, so they must be ignored on read.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import {
  TTSSelectionProvider,
  useTTSSelection,
} from '@/lib/contexts/TTSSelectionContext';
import {
  DEFAULT_SINGLE_TTS_MODEL,
  DEFAULT_SINGLE_TTS_VOICE,
} from '@/lib/voice/constants';

vi.mock('@/lib/contexts/ModelSelectionContext', () => ({
  useModelSelection: () => ({
    availableModels: [],
    isLoadingModels: false,
    modelsError: null,
  }),
}));

const STORAGE_KEY = 'scribomate_tts_selection';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TTSSelectionProvider>{children}</TTSSelectionProvider>
);

describe('TTSSelectionContext — defaults & legacy migration', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts on the Gemini default when localStorage is empty', async () => {
    const { result } = renderHook(() => useTTSSelection(), { wrapper });

    await waitFor(() => {
      expect(result.current.selectedModel).toBe(DEFAULT_SINGLE_TTS_MODEL);
      expect(result.current.selectedVoice).toBe(DEFAULT_SINGLE_TTS_VOICE);
    });
  });

  it('ignores a legacy google/tts-neural2 entry on load', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        modelName: 'google/tts-neural2',
        voiceId: 'de-DE-Neural2-G',
      })
    );

    const { result } = renderHook(() => useTTSSelection(), { wrapper });

    await waitFor(() => {
      expect(result.current.selectedModel).toBe(DEFAULT_SINGLE_TTS_MODEL);
      expect(result.current.selectedVoice).toBe(DEFAULT_SINGLE_TTS_VOICE);
    });
  });

  it('carries a stored retired Gemini 3.1 entry over to the current model, keeping the voice', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        modelName: 'gemini-3.1-flash-tts-preview',
        voiceId: 'Charon',
      })
    );

    const { result } = renderHook(() => useTTSSelection(), { wrapper });

    await waitFor(() => {
      expect(result.current.selectedModel).toBe(DEFAULT_SINGLE_TTS_MODEL);
      expect(result.current.selectedVoice).toBe('Charon');
    });
  });

  it('drops per-locale selections pinned to legacy models, carries Gemini 3.1 ones over to the current model', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        modelName: 'gemini-3.1-flash-tts-preview',
        voiceId: 'Kore',
        localeSelections: {
          de: { modelName: 'google/tts-neural2', voiceId: 'de-DE-Neural2-G' },
          en: { modelName: 'gemini-3.1-flash-tts-preview', voiceId: 'Kore' },
        },
      })
    );

    const { result } = renderHook(() => useTTSSelection(), { wrapper });

    await waitFor(() => {
      expect(result.current.localeSelections).toEqual({
        en: { modelName: DEFAULT_SINGLE_TTS_MODEL, voiceId: 'Kore' },
      });
    });
    expect(result.current.getVoiceForLocale('de')).toBeNull();
    expect(result.current.getVoiceForLocale('en')).toEqual({
      modelName: DEFAULT_SINGLE_TTS_MODEL,
      voiceId: 'Kore',
    });
  });
});
