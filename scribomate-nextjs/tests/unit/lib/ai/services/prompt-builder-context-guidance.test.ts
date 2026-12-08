/**
 * Integration Tests for PromptBuilderService with Context Guidance
 *
 * Tests that contextGuidance is correctly applied to prompts based on BookContextMetadata.
 */

import { describe, it, expect } from 'vitest';
import { PromptBuilderService } from '@/lib/ai/services/prompt-builder.service';
import { BookContextMetadata } from '@/lib/ai/prompts/types';

describe('PromptBuilderService - Context Guidance Integration', () => {
  describe('Plot Prompts with contextGuidance', () => {
    it('should include CHARACTER INTEGRATION when characters exist', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: false,
        hasSetting: false,
        hasPlot: false,
        hasCharacters: true,  // ← Key condition
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
        characterCount: 2,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'plot',
        locale: 'en',
        userInput: 'Epic fantasy quest',
        contextMetadata,
      });

      expect(result.userMessage).toContain('CHARACTER INTEGRATION');
      expect(result.userMessage).toContain('story arcs for the existing characters');
    });

    it('should include SETTING CONSTRAINTS when setting exists', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: false,
        hasSetting: true,  // ← Key condition
        hasPlot: false,
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'plot',
        locale: 'en',
        userInput: 'Epic fantasy quest',
        contextMetadata,
      });

      expect(result.userMessage).toContain('SETTING CONSTRAINTS');
      expect(result.userMessage).toContain('established setting');
    });

    it('should include GENRE ALIGNMENT when genre exists', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: true,  // ← Key condition
        hasSetting: false,
        hasPlot: false,
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'plot',
        locale: 'en',
        userInput: 'Epic fantasy quest',
        contextMetadata,
      });

      expect(result.userMessage).toContain('GENRE ALIGNMENT');
      expect(result.userMessage).toContain('genre conventions');
    });

    it('should include ALL guidance when all entities exist', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: true,
        hasSetting: true,
        hasPlot: false,
        hasCharacters: true,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
        characterCount: 3,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'plot',
        locale: 'en',
        userInput: 'Epic fantasy quest',
        contextMetadata,
      });

      expect(result.userMessage).toContain('CHARACTER INTEGRATION');
      expect(result.userMessage).toContain('SETTING CONSTRAINTS');
      expect(result.userMessage).toContain('GENRE ALIGNMENT');
    });

    it('should NOT include guidance when no context metadata provided', () => {
      const result = PromptBuilderService.buildPrompt({
        entityName: 'plot',
        locale: 'en',
        userInput: 'Epic fantasy quest',
        // NO contextMetadata
      });

      expect(result.userMessage).not.toContain('CHARACTER INTEGRATION');
      expect(result.userMessage).not.toContain('SETTING CONSTRAINTS');
      expect(result.userMessage).not.toContain('GENRE ALIGNMENT');
    });

    it('should NOT include guidance when entities do not exist', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: false,
        hasSetting: false,
        hasPlot: false,
        hasCharacters: false,  // ← No characters
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'plot',
        locale: 'en',
        userInput: 'Epic fantasy quest',
        contextMetadata,
      });

      expect(result.userMessage).not.toContain('CHARACTER INTEGRATION');
    });

    it('should work with German locale (CHARAKTERINTEGRATION)', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: false,
        hasSetting: false,
        hasPlot: false,
        hasCharacters: true,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'plot',
        locale: 'de',
        userInput: 'Epische Fantasy-Quest',
        contextMetadata,
      });

      expect(result.userMessage).toContain('CHARAKTERINTEGRATION');
      expect(result.userMessage).toContain('Story-Arcs');
    });
  });

  describe('Character Prompts with contextGuidance', () => {
    it('should include CHARACTER INDEPENDENCE warning when plot exists', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: false,
        hasSetting: false,
        hasPlot: true,  // ← Key condition
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'character',
        locale: 'en',
        userInput: 'Brave heroes',
        contextMetadata,
      });

      expect(result.userMessage).toContain('CHARACTER INDEPENDENCE');
      expect(result.userMessage).toContain('not servants of the plot');
    });

    it('should include SETTING INTEGRATION when setting exists', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: false,
        hasSetting: true,  // ← Key condition
        hasPlot: false,
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'character',
        locale: 'en',
        userInput: 'Brave heroes',
        contextMetadata,
      });

      expect(result.userMessage).toContain('SETTING INTEGRATION');
      expect(result.userMessage).toContain('established setting');
    });

    it('should include GENRE CONVENTIONS when genre exists', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: true,  // ← Key condition
        hasSetting: false,
        hasPlot: false,
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'character',
        locale: 'en',
        userInput: 'Brave heroes',
        contextMetadata,
      });

      expect(result.userMessage).toContain('GENRE CONVENTIONS');
    });

    it('should NOT include warnings when plot does not exist', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: false,
        hasSetting: false,
        hasPlot: false,  // ← No plot
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'character',
        locale: 'en',
        userInput: 'Brave heroes',
        contextMetadata,
      });

      expect(result.userMessage).not.toContain('CHARACTER INDEPENDENCE');
      expect(result.userMessage).not.toContain('not servants of the plot');
    });

    it('should work with German locale (CHARAKTERUNABHÄNGIGKEIT)', () => {
      const contextMetadata: BookContextMetadata = {
        hasGenre: false,
        hasSetting: false,
        hasPlot: true,
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'character',
        locale: 'de',
        userInput: 'Mutige Helden',
        contextMetadata,
      });

      expect(result.userMessage).toContain('CHARAKTERUNABHÄNGIGKEIT');
      expect(result.userMessage).toContain('Grundlage der Geschichte');
    });
  });

  describe('Draft Prompts (Section Creator) with contextGuidance', () => {
    const fullContext: BookContextMetadata = {
      hasGenre: true,
      hasSetting: true,
      hasPlot: true,
      hasCharacters: true,
      hasNarrative: true,
      hasStyle: true,
      hasAudience: true,
    };

    it('should include NARRATIVE & STYLE with HIGHEST PRIORITY (Prio 1)', () => {
      const result = PromptBuilderService.buildPrompt({
        entityName: 'drafts',
        locale: 'en',
        userInput: 'Create a draft',
        contextMetadata: fullContext,
      });

      expect(result.systemMessage).toContain('CRITICAL - NARRATIVE & STYLE (HIGHEST PRIORITY)');
      expect(result.systemMessage).toContain('NON-NEGOTIABLE');
    });

    it('should include CHARACTER FIDELITY (Prio 2)', () => {
      const result = PromptBuilderService.buildPrompt({
        entityName: 'drafts',
        locale: 'en',
        userInput: 'Create a draft',
        contextMetadata: fullContext,
      });

      expect(result.systemMessage).toContain('IMPORTANT - CHARACTER FIDELITY');
      expect(result.systemMessage).toContain('Act and speak EXCLUSIVELY "in character"');
    });

    it('should include GENRE & AUDIENCE (Prio 3)', () => {
      const result = PromptBuilderService.buildPrompt({
        entityName: 'drafts',
        locale: 'en',
        userInput: 'Create a draft',
        contextMetadata: fullContext,
      });

      expect(result.systemMessage).toContain('GUIDELINE - GENRE & AUDIENCE');
      expect(result.systemMessage).toContain('conventions, tropes, and expectations');
    });

    it('should include PLOT & SETTING (Prio 4)', () => {
      const result = PromptBuilderService.buildPrompt({
        entityName: 'drafts',
        locale: 'en',
        userInput: 'Create a draft',
        contextMetadata: fullContext,
      });

      expect(result.systemMessage).toContain('CONTEXT - PLOT & SETTING');
      expect(result.systemMessage).toContain('serves the overarching PLOT');
    });

    it('should respect the hierarchy order in the generated prompt', () => {
      const result = PromptBuilderService.buildPrompt({
        entityName: 'drafts',
        locale: 'en',
        userInput: 'Create a draft',
        contextMetadata: fullContext,
      });

      const narrativeIndex = result.systemMessage.indexOf('CRITICAL - NARRATIVE & STYLE');
      const characterIndex = result.systemMessage.indexOf('IMPORTANT - CHARACTER FIDELITY');
      const genreIndex = result.systemMessage.indexOf('GUIDELINE - GENRE & AUDIENCE');
      const plotIndex = result.systemMessage.indexOf('CONTEXT - PLOT & SETTING');

      // Assert order: Narrative < Character < Genre < Plot
      expect(narrativeIndex).toBeLessThan(characterIndex);
      expect(characterIndex).toBeLessThan(genreIndex);
      expect(genreIndex).toBeLessThan(plotIndex);
    });

    it('should work correctly with German locale', () => {
      const result = PromptBuilderService.buildPrompt({
        entityName: 'drafts',
        locale: 'de',
        userInput: 'Erstelle Entwurf',
        contextMetadata: fullContext,
      });

      expect(result.systemMessage).toContain('KRITISCH - NARRATIV & STIL (HÖCHSTE PRIORITÄT)');
      expect(result.systemMessage).toContain('WICHTIG - CHARAKTER-TREUE');
      expect(result.systemMessage).toContain('RICHTLINIE - GENRE & ZIELGRUPPE');
      expect(result.systemMessage).toContain('KONTEXT - PLOT & SETTING');
    });
  });

  describe('Optional contextGuidance (graceful degradation)', () => {
    it('should work for entities without contextGuidance defined (e.g., genre)', () => {
      // Genre doesn't use contextGuidance - should work fine
      const contextMetadata: BookContextMetadata = {
        hasGenre: true,
        hasSetting: true,
        hasPlot: false,
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };

      const result = PromptBuilderService.buildPrompt({
        entityName: 'genre',
        locale: 'en',
        userInput: 'Fantasy with magic',
        contextMetadata,
      });

      // Should build successfully without errors
      expect(result.systemMessage).toBeTruthy();
      expect(result.userMessage).toBeTruthy();
      expect(result.userMessage).toContain('Fantasy with magic');
    });

    it('should work without contextMetadata (empty book context)', () => {
      // No context available - should work fine, just no additional guidance
      const result = PromptBuilderService.buildPrompt({
        entityName: 'plot',
        locale: 'en',
        userInput: 'Epic quest',
        // No contextMetadata provided
      });

      expect(result.systemMessage).toBeTruthy();
      expect(result.userMessage).toBeTruthy();
      expect(result.userMessage).toContain('Epic quest');
      // Should NOT include context guidance
      expect(result.userMessage).not.toContain('CHARACTER INTEGRATION');
    });
  });
});
