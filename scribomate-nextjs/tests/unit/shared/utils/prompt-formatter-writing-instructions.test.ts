/**
 * Tests for formatWritingInstructions in prompt-formatter.ts
 *
 * Verifies the two-level writing guidance generation with:
 * - Style Foundation: from Narrative/Style or BookType defaults
 * - Scene Character: from Beat (always present - scene-style fields are required)
 * - Integrative formatting that emphasizes organic interplay
 */

import { describe, it, expect } from 'vitest';
import {
  formatWritingInstructions,
  formatWritingGuidanceForBeat,
  resolveWritingGuidance,
  resolveWritingDimensions,
} from '@/shared/utils/request-parser/prompt-formatter';
import { BookType } from '@/shared/config/book-types.config';
import type { SectionBeat } from '@/shared/types/wizard.types';

describe('Writing Guidance System', () => {
  describe('resolveWritingGuidance (two-level resolution)', () => {
    it('separates global and scene levels correctly', () => {
      const beat: SectionBeat = {
        id: 'test-beat',
        goal: 'test goal',
        conflict: 'test conflict',
        turn: 'test turn',
        contentBullets: [],
        scenePacing: 'rapid and breathless',
        sceneEmotionalTone: 'tense with mounting dread',
      };

      const guidance = resolveWritingGuidance({
        narrative: {
          writingDefaults: {
            defaultPacing: 'measured and deliberate',
            defaultDetailLevel: 'rich and immersive',
            defaultSceneApproach: 'fully immersive',
          },
        },
        style: {
          emotionalDefaults: {
            defaultEmotionalRange: 'nuanced and restrained',
            proseConstraints: 'avoid clichés',
            toneGuardrails: 'maintain hope',
          },
        },
        beat,
        bookType: BookType.Novel,
      });

      // Global values should come from narrative/style
      expect(guidance.global.pacing).toBe('measured and deliberate');
      expect(guidance.global.emotionalRange).toBe('nuanced and restrained');
      expect(guidance.globalSources.pacing).toBe('narrative');
      expect(guidance.globalSources.emotionalRange).toBe('style');

      // Scene values should only include what beat has
      expect(guidance.scene.pacing).toBe('rapid and breathless');
      expect(guidance.scene.emotionalTone).toBe('tense with mounting dread');
      expect(guidance.scene.detailLevel).toBeUndefined(); // Beat didn't set this
      expect(guidance.hasBeatOverrides).toBe(true);

      // Context tracking
      expect(guidance.context.hasNarrative).toBe(true);
      expect(guidance.context.hasStyle).toBe(true);
    });

    it('uses BookType defaults when no narrative/style (German)', () => {
      const guidance = resolveWritingGuidance({
        bookType: BookType.ChildrensBook,
        locale: 'de',
      });

      // Should get ChildrensBook defaults in German
      expect(guidance.globalSources.pacing).toBe('bookType');
      expect(guidance.global.pacing).toBe('flott und mitreißend, kurze Szenen');
      expect(guidance.context.hasNarrative).toBe(false);
      expect(guidance.context.hasStyle).toBe(false);
      expect(guidance.hasBeatOverrides).toBe(false);
    });

    it('uses BookType defaults when no narrative/style (English)', () => {
      const guidance = resolveWritingGuidance({
        bookType: BookType.ChildrensBook,
        locale: 'en',
      });

      // Should get ChildrensBook defaults in English
      expect(guidance.globalSources.pacing).toBe('bookType');
      expect(guidance.global.pacing).toBe('brisk and engaging, short scenes');
      expect(guidance.context.hasNarrative).toBe(false);
      expect(guidance.context.hasStyle).toBe(false);
      expect(guidance.hasBeatOverrides).toBe(false);
    });

    it('uses generic defaults when nothing available', () => {
      const guidance = resolveWritingGuidance({});

      expect(guidance.globalSources.pacing).toBe('bookType');
      expect(guidance.global.pacing).toBeTruthy();
      expect(guidance.global.proseConstraints).toBeTruthy();
      expect(guidance.hasBeatOverrides).toBe(false);
    });
  });

  describe('formatWritingInstructions (Draft context - German)', () => {
    it('shows style foundation and scene character with integrative formatting', () => {
      const beat: SectionBeat = {
        id: 'test-beat',
        goal: 'test goal',
        conflict: 'test conflict',
        turn: 'test turn',
        contentBullets: [],
        scenePacing: 'rasant und atemlos',
        sceneEmotionalTone: 'angespannt',
      };

      const result = formatWritingInstructions({
        narrative: { writingDefaults: { defaultPacing: 'gemächlich' } },
        style: { emotionalDefaults: { defaultEmotionalRange: 'ruhig' } },
        beat,
        bookType: BookType.Novel,
        locale: 'de',
      });

      // Header
      expect(result).toContain('# SCHREIB-ANWEISUNGEN');

      // Style Foundation section (no source explanation - LLM doesn't need to know)
      expect(result).toContain('## STIL-FUNDAMENT');
      expect(result).toContain('Grundtempo');
      expect(result).toContain('gemächlich');

      // Scene Character section
      expect(result).toContain('## SZENEN-CHARAKTER');
      expect(result).toContain('rasant und atemlos');

      // Integration instructions (no more "override" language)
      expect(result).toContain('## ZUSAMMENSPIEL');
      expect(result).toContain('organisch zusammenwirken');
      expect(result).toContain('DNA der Geschichte');
    });

    it('uses BookType defaults seamlessly when no narrative/style', () => {
      const beat: SectionBeat = {
        id: 'test-beat',
        goal: 'test goal',
        conflict: 'test conflict',
        turn: 'test turn',
        contentBullets: [],
        scenePacing: 'schnell',
        sceneEmotionalTone: 'aufregend',
      };

      const result = formatWritingInstructions({
        beat,
        bookType: BookType.ChildrensBook,
        locale: 'de',
      });

      // Should use BookType defaults without mentioning "defaults" or "fallback"
      // LLM sees the same structure regardless of data source
      expect(result).toContain('## STIL-FUNDAMENT');
      expect(result).toContain('flott und mitreißend'); // ChildrensBook default pacing (German)

      // No "Standardwerte" or "Erstelle Narrativ" instructions
      expect(result).not.toContain('Standardwerte');
      expect(result).not.toContain('Erstelle Narrativ');

      // Scene character should still be present
      expect(result).toContain('## SZENEN-CHARAKTER');
    });

    it('merges narrative values with BookType defaults seamlessly', () => {
      const beat: SectionBeat = {
        id: 'test-beat',
        goal: 'test goal',
        conflict: 'test conflict',
        turn: 'test turn',
        contentBullets: [],
        scenePacing: 'langsam',
        sceneEmotionalTone: 'nachdenklich',
      };

      const result = formatWritingInstructions({
        narrative: { writingDefaults: { defaultPacing: 'langsam' } },
        beat,
        bookType: BookType.Novel,
        locale: 'de',
      });

      // Should contain narrative value for pacing
      expect(result).toContain('langsam');
      // Should have all sections without source explanation
      expect(result).toContain('## STIL-FUNDAMENT');
      expect(result).toContain('## SZENEN-CHARAKTER');
      // No source explanation
      expect(result).not.toContain('Basierend auf');
      expect(result).not.toContain('Standardwerte');
    });

    it('merges style values with BookType defaults seamlessly', () => {
      const beat: SectionBeat = {
        id: 'test-beat',
        goal: 'test goal',
        conflict: 'test conflict',
        turn: 'test turn',
        contentBullets: [],
        scenePacing: 'moderat',
        sceneEmotionalTone: 'neutral',
      };

      const result = formatWritingInstructions({
        style: { emotionalDefaults: { proseConstraints: 'keine Klischees' } },
        beat,
        bookType: BookType.Novel,
        locale: 'de',
      });

      // Should contain style value
      expect(result).toContain('keine Klischees');
      // Should have all sections without source explanation
      expect(result).toContain('## STIL-FUNDAMENT');
      expect(result).toContain('## SZENEN-CHARAKTER');
      // No source explanation
      expect(result).not.toContain('Basierend auf');
    });
  });

  describe('formatWritingInstructions (Draft context - English)', () => {
    it('shows style foundation and scene character with integrative formatting', () => {
      const beat: SectionBeat = {
        id: 'test-beat',
        goal: 'test goal',
        conflict: 'test conflict',
        turn: 'test turn',
        contentBullets: [],
        scenePacing: 'rapid and breathless',
        sceneEmotionalTone: 'tense',
      };

      const result = formatWritingInstructions({
        narrative: { writingDefaults: { defaultPacing: 'slow' } },
        beat,
        bookType: BookType.Novel,
        locale: 'en',
      });

      expect(result).toContain('# WRITING INSTRUCTIONS');
      expect(result).toContain('## STYLE FOUNDATION');
      expect(result).toContain('## SCENE CHARACTER');
      expect(result).toContain('rapid and breathless');
      expect(result).toContain('## INTEGRATION');
      expect(result).toContain('organically');
    });

    it('uses generic defaults seamlessly when no narrative/style/bookType', () => {
      const beat: SectionBeat = {
        id: 'test-beat',
        goal: 'test goal',
        conflict: 'test conflict',
        turn: 'test turn',
        contentBullets: [],
        scenePacing: 'moderate',
        sceneEmotionalTone: 'calm',
      };

      const result = formatWritingInstructions({
        beat,
        locale: 'en',
      });

      // Should have all sections without source explanation
      expect(result).toContain('## STYLE FOUNDATION');
      expect(result).toContain('## SCENE CHARACTER');
      // No "defaults" or instructions to create narrative/style
      expect(result).not.toContain('defaults');
      expect(result).not.toContain('Create narrative and style');
    });
  });

  describe('formatWritingGuidanceForBeat (Beat context - German)', () => {
    it('shows only global level for beat generation', () => {
      const result = formatWritingGuidanceForBeat({
        narrative: { writingDefaults: { defaultPacing: 'gemächlich' } },
        style: { emotionalDefaults: { defaultEmotionalRange: 'ruhig' } },
        bookType: BookType.Novel,
        locale: 'de',
      });

      // Header
      expect(result).toContain('# GLOBALE SCHREIB-VORGABEN');

      // Instruction for beat creation (no source explanation)
      expect(result).toContain('szenen-spezifischen Felder');
      expect(result).toContain('können diese globalen Werte');

      // Global values from narrative/style
      expect(result).toContain('## STIL-RICHTLINIEN');
      expect(result).toContain('Basis-Tempo');
      expect(result).toContain('gemächlich'); // From narrative

      // Should NOT contain scene-specific sections (beat creates those)
      expect(result).not.toContain('SZENEN-CHARAKTER');
      // No source explanation
      expect(result).not.toContain('Basierend auf');
    });

    it('uses BookType defaults seamlessly when no narrative/style', () => {
      const result = formatWritingGuidanceForBeat({
        bookType: BookType.YoungAdult,
        locale: 'de',
      });

      // Should contain YoungAdult defaults without mentioning "defaults"
      expect(result).toContain('dynamisch'); // YoungAdult default pacing (German)
      expect(result).toContain('## STIL-RICHTLINIEN');
      // No source explanation
      expect(result).not.toContain('Standardwerte');
      expect(result).not.toContain('Genre-typische');
    });
  });

  describe('formatWritingGuidanceForBeat (Beat context - English)', () => {
    it('shows only global level without source explanation', () => {
      const result = formatWritingGuidanceForBeat({
        narrative: { writingDefaults: { defaultPacing: 'slow' } },
        bookType: BookType.Novel,
        locale: 'en',
      });

      expect(result).toContain('# GLOBAL WRITING GUIDELINES');
      expect(result).toContain('## STYLE GUIDELINES');
      expect(result).toContain('scene-specific fields');
      expect(result).toContain('slow'); // From narrative
      expect(result).not.toContain('SCENE CHARACTER');
      // No source explanation
      expect(result).not.toContain('Based on');
      expect(result).not.toContain('defaults');
    });
  });

  // Legacy test for backwards compatibility
  describe('resolveWritingDimensions (deprecated, backwards compat)', () => {
    it('still resolves with fallback hierarchy', () => {
      const beat: SectionBeat = {
        id: 'test-beat',
        goal: 'test goal',
        conflict: 'test conflict',
        turn: 'test turn',
        contentBullets: [],
        scenePacing: 'rapid',
      };

      const dimensions = resolveWritingDimensions({
        narrative: { writingDefaults: { defaultPacing: 'slow' } },
        beat,
        bookType: BookType.Novel,
      });

      // Beat value takes priority
      expect(dimensions.scenePacing).toBe('rapid');
      expect(dimensions.sources.scenePacing).toBe('beat');
    });
  });
});
