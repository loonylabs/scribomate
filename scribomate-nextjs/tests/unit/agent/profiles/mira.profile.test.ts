/**
 * Unit tests for the Mira pipeline profile.
 *
 * The profile MUST produce the same useCaseOverrides + default values when
 * called from estimateCredits AND from executePipeline — otherwise the
 * pre-flight reservation drifts from the runtime worst-case, which crashes
 * the pipeline mid-run. See docs/architecture/credit-reservation-flow.md.
 *
 * @see src/lib/services/agent/profiles/mira.profile.ts
 */

import { describe, it, expect } from 'vitest';
import {
  applyMiraProfile,
  resolveMiraPipelineOptions,
} from '@/lib/services/agent/profiles/mira.profile';

describe('mira.profile', () => {
  describe('applyMiraProfile', () => {
    it('pins brainstorming use cases to flash-lite + reasoning=none', () => {
      const result = applyMiraProfile(undefined);
      expect(result.useCaseOverrides?.['whiteboard-chat']).toEqual({
        model: 'gemini-3.1-flash-lite',
        reasoningEffort: 'none',
      });
      expect(result.useCaseOverrides?.['agent-conversation-reflection']).toEqual({
        model: 'gemini-3.1-flash-lite',
        reasoningEffort: 'none',
      });
    });

    it('sets concept + section to reasoning=none WITHOUT a model pin (resolve to allround default)', () => {
      // No model pin → the resolver falls through to the UseCase's default tier
      // (allround → Kimi K2.5). Keeping this tier-based means a future allround
      // swap needs no profile change.
      const result = applyMiraProfile(undefined);
      expect(result.useCaseOverrides?.['generate-whiteboard-story-concept']).toEqual({
        reasoningEffort: 'none',
      });
      expect(result.useCaseOverrides?.['generate-whiteboard-story-section']).toEqual({
        reasoningEffort: 'none',
      });
    });

    it('sets conversationRounds to 8 by default', () => {
      // Mira intentionally over-brainstorms (cheap flash-lite rounds) to give
      // Concept+Sections more material to work with.
      const result = applyMiraProfile(undefined);
      expect(result.conversationRounds).toBe(8);
    });

    it('sets sectionDensity to compact by default', () => {
      const result = applyMiraProfile(undefined);
      expect(result.sectionDensity).toBe('compact');
    });

    // Default (defensive) — Mira routes are expected to derive sectionCount
    // from the child's age and pass it explicitly. The 5 is only reached when
    // no caller-provided value exists.
    // Note: `targetAgeGroup` is NOT a Mira-profile option (locked by
    // `targetAgeGroup-consolidation.test.ts`); age-derivation happens
    // route-side via `sectionCountForAgeGroup`.
    it('falls back to sectionCount 5 when caller does not provide one', () => {
      const result = applyMiraProfile(undefined);
      expect(result.sectionCount).toBe(5);
    });

    it('preserves caller-provided sectionCount (caller wins)', () => {
      const result = applyMiraProfile({ sectionCount: 3 });
      expect(result.sectionCount).toBe(3);
    });

    // Regression: without an explicit dialogDensity, the concept-prompt
    // template silently dropped the dialog-planning line (numeric guard), so
    // the LLM got no dialog target and fell back to narrative feel. 40 matches
    // the Whiteboard modal default for parity.
    it('sets dialogDensity to 40 by default', () => {
      const result = applyMiraProfile(undefined);
      expect(result.dialogDensity).toBe(40);
    });

    it('preserves caller-provided dialogDensity (caller wins)', () => {
      const result = applyMiraProfile({ dialogDensity: 60 });
      expect(result.dialogDensity).toBe(60);
    });

    it('marks the profile field on the merged options', () => {
      const result = applyMiraProfile(undefined);
      expect(result.profile).toBe('mira');
    });

    it('preserves caller-provided conversationRounds (caller wins)', () => {
      const result = applyMiraProfile({ conversationRounds: 5 });
      expect(result.conversationRounds).toBe(5);
    });

    it('preserves caller-provided useCaseOverrides on collision (caller wins per key)', () => {
      const result = applyMiraProfile({
        useCaseOverrides: {
          'whiteboard-chat': { model: 'custom-model' },
        },
      });
      expect(result.useCaseOverrides?.['whiteboard-chat']).toEqual({ model: 'custom-model' });
      // Other Mira overrides remain untouched.
      expect(result.useCaseOverrides?.['agent-conversation-reflection']).toEqual({
        model: 'gemini-3.1-flash-lite',
        reasoningEffort: 'none',
      });
    });
  });

  describe('resolveMiraPipelineOptions', () => {
    it('returns input unchanged when profile is not mira', () => {
      const input = { pipelineMode: 'full' as const, conversationRounds: 4 };
      const result = resolveMiraPipelineOptions(input);
      expect(result.conversationRounds).toBe(4);
      expect(result.useCaseOverrides).toBeUndefined();
    });

    it('returns empty options when input is undefined and profile not requested', () => {
      const result = resolveMiraPipelineOptions(undefined);
      expect(result).toEqual({});
    });

    it('applies the Mira profile when profile=mira is requested', () => {
      const result = resolveMiraPipelineOptions({ profile: 'mira' });
      expect(result.profile).toBe('mira');
      expect(result.conversationRounds).toBe(8);
      expect(result.useCaseOverrides?.['whiteboard-chat']?.model).toBe('gemini-3.1-flash-lite');
    });

    it('produces identical output across two calls — estimate/execute symmetry', () => {
      // Same input passed through twice — bytewise identical merged shape.
      const input = { profile: 'mira' as const, sectionCount: 4 };
      const a = resolveMiraPipelineOptions(input);
      const b = resolveMiraPipelineOptions(input);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    });
  });
});
