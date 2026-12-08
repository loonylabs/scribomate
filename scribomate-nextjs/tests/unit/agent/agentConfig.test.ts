/**
 * Tests for Agent Config
 *
 * @since AI Agent v1.0 (Story 1)
 */

import { describe, test, expect } from 'vitest';
import { buildAgentConfig, AGENT_DEFAULTS } from '@/lib/services/agent/agent.config';

describe('buildAgentConfig', () => {
  test('applies defaults for missing optional fields', () => {
    const config = buildAgentConfig({
      concept: 'A dragon story',
      language: 'de',
      bookType: 'childrens_book',
    });

    expect(config.concept).toBe('A dragon story');
    expect(config.language).toBe('de');
    expect(config.bookType).toBe('childrens_book');
    expect(config.maxRetries).toBe(AGENT_DEFAULTS.maxRetries);
    expect(config.videoFormat).toBe(AGENT_DEFAULTS.videoFormat);
    // Models are optional overrides — not set in AGENT_DEFAULTS
    expect(config.contentModel).toBeUndefined();
  });

  test('overrides defaults with provided values', () => {
    const config = buildAgentConfig({
      concept: 'A dragon story',
      language: 'en',
      bookType: 'novel',
      maxRetries: 5,
      contentModel: 'gemini-2.5-pro',
      videoFormat: '9:16',
    });

    expect(config.maxRetries).toBe(5);
    expect(config.contentModel).toBe('gemini-2.5-pro');
    expect(config.videoFormat).toBe('9:16');
  });

  test('preserves all default values', () => {
    expect(AGENT_DEFAULTS.maxRetries).toBe(3);
    expect(AGENT_DEFAULTS.momentDensity).toBe('maximum');
    expect(AGENT_DEFAULTS.enableAnimationVariants).toBe(true);
    expect(AGENT_DEFAULTS.videoFormat).toBe('16:9');
    expect(AGENT_DEFAULTS.enableKaraoke).toBe(false);
    // Models are optional overrides — per-UseCase defaults from usecase.config.ts
    expect(AGENT_DEFAULTS.contentModel).toBeUndefined();
    expect(AGENT_DEFAULTS.qualityModel).toBeUndefined();
    expect(AGENT_DEFAULTS.directorModel).toBeUndefined();
  });

  // Regression: a partial caller (e.g. WhiteboardAgentPipelineOrchestrator
  // spreading options.* — where missing options come back as `undefined`)
  // must not wipe defaults. JS spread copies undefined-valued properties,
  // so {...AGENT_DEFAULTS, ...{sectionCount: undefined}} silently became
  // {sectionCount: undefined} pre-fix, which then leaked into the concept
  // prompt as the literal string "exakt undefined".
  test('undefined values in input do NOT overwrite defaults', () => {
    const config = buildAgentConfig({
      concept: 'A dragon story',
      language: 'de',
      bookType: 'childrens_book',
      sectionCount: undefined,
      sectionDensity: undefined,
      conversationRounds: undefined,
    });

    expect(config.sectionCount).toBe(AGENT_DEFAULTS.sectionCount);
    expect(config.sectionDensity).toBe(AGENT_DEFAULTS.sectionDensity);
    expect(config.conversationRounds).toBe(AGENT_DEFAULTS.conversationRounds);
  });

  test('explicit values still override defaults (regression guard for previous fix)', () => {
    const config = buildAgentConfig({
      concept: 'A dragon story',
      language: 'de',
      bookType: 'childrens_book',
      sectionCount: 7,
      sectionDensity: 'rich',
    });

    expect(config.sectionCount).toBe(7);
    expect(config.sectionDensity).toBe('rich');
  });
});
