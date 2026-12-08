/**
 * Agent Default Configuration
 *
 * Default values for the agent pipeline. These can be overridden
 * per-run via the API request body.
 *
 * @since AI Agent v1.0 (Story 1: Agent Foundation)
 */

import type { AgentConfig } from './agent.types';

/**
 * Default agent configuration.
 * Concept, language, and bookType must always be provided explicitly.
 */
export const AGENT_DEFAULTS: Omit<AgentConfig, 'concept' | 'language' | 'bookType'> = {
  mode: 'whiteboard-story',

  maxRetries: 3,

  // Model defaults come from usecase.config.ts (per-UseCase).
  // contentModel, qualityModel, directorModel are optional overrides — not set here.

  momentDensity: 'maximum',
  enableAnimationVariants: true,
  videoFormat: '16:9',
  // Disabled together with the Whisper STT pipeline removal.
  // See featureFlags.ts (`karaokeEnabled`) for reactivation steps.
  enableKaraoke: false,

  // Whiteboard-story mode defaults
  conversationRounds: 4,
  sectionCount: 5,
  sectionDensity: 'standard',
};

/**
 * Build a full AgentConfig by merging user input with defaults.
 *
 * `undefined` values in `input` are filtered out so they don't overwrite
 * `AGENT_DEFAULTS`. JavaScript's spread copies own properties whose value is
 * `undefined`, so `{...{a:5}, ...{a:undefined}}` evaluates to `{a:undefined}`
 * — a partial caller (e.g. the Spark-Lite profile that doesn't set
 * `sectionCount`) would silently wipe the default. Stripping undefined keys
 * makes the merge fall through to the default, which is what callers expect.
 */
export function buildAgentConfig(
  input: Pick<AgentConfig, 'concept' | 'language' | 'bookType'> &
    Partial<Omit<AgentConfig, 'concept' | 'language' | 'bookType'>>
): AgentConfig {
  const definedInput = Object.fromEntries(
    Object.entries(input).filter(([, v]) => v !== undefined),
  );
  return {
    ...AGENT_DEFAULTS,
    ...definedInput,
  } as AgentConfig;
}
