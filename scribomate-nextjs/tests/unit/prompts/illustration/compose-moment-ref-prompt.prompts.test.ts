/**
 * Tests for Compose Moment Ref Prompt Prompts
 *
 * Validates system message and user message builders for the compose flow.
 */

import { describe, it, expect } from 'vitest';
import {
  getComposeMomentRefPromptSystemMessage,
  buildComposeMomentRefPromptUserMessage,
} from '@/lib/ai/prompts/illustration/compose-moment-ref-prompt.prompts';
import type { ComposeMomentRefPromptInput } from '@/shared/types/tti.usecase.types';

describe('Compose Moment Ref Prompt Prompts', () => {
  const mockInput: ComposeMomentRefPromptInput = {
    sectionText: 'Todd hopped through the forest, his wet fur glistening in the morning light. The old treehouse stood tall among the oaks.',
    momentDescription: 'Todd tumbles through the treehouse hatch, soaking wet and surprised.',
    selectedElements: [
      {
        name: 'pink fluffy slipper',
        visualDescription: 'A large, fluffy pink slipper with soft fabric texture and rounded toe',
        category: 'object',
        isShared: true,
      },
      {
        name: 'warm lantern',
        visualDescription: 'A small brass lantern with orange flickering glow',
        category: 'object',
        isShared: true,
      },
    ],
    deselectedElements: [
      {
        name: 'blue curtain',
        visualDescription: 'A heavy blue velvet curtain with gold tassels',
        category: 'environment',
        isShared: false,
      },
    ],
    characters: [
      { name: 'Todd', visualDescription: 'small fluffy rabbit with big brown eyes and white fur' },
    ],
    visualElements: ['treehouse interior', 'wooden slats'],
    mood: 'surprise and warmth',
    storyTitle: 'Todd and the Treehouse',
  };

  describe('getComposeMomentRefPromptSystemMessage', () => {
    it('should contain TRANSFER element instructions', () => {
      const message = getComposeMomentRefPromptSystemMessage();
      expect(message).toContain('TRANSFER');
    });

    it('should contain EXCLUDE element instructions', () => {
      const message = getComposeMomentRefPromptSystemMessage();
      expect(message).toContain('EXCLUDE');
    });

    it('should reference frozen moment principle', () => {
      const message = getComposeMomentRefPromptSystemMessage();
      expect(message).toContain('frozen moment');
    });

    it('should require JSON output format', () => {
      const message = getComposeMomentRefPromptSystemMessage();
      expect(message).toContain('JSON');
    });

    it('should mention 120 word maximum', () => {
      const message = getComposeMomentRefPromptSystemMessage();
      expect(message).toContain('120 words');
    });

    it('should instruct to use exact visual descriptions for TRANSFER elements', () => {
      const message = getComposeMomentRefPromptSystemMessage();
      expect(message).toContain('exact visual');
    });

    it('should ban temporal words', () => {
      const message = getComposeMomentRefPromptSystemMessage();
      expect(message).toContain('suddenly');
      expect(message).toContain('NEVER');
    });
  });

  describe('buildComposeMomentRefPromptUserMessage', () => {
    it('should include full section text', () => {
      const message = buildComposeMomentRefPromptUserMessage(mockInput);
      expect(message).toContain('Todd hopped through the forest');
      expect(message).toContain('SECTION CONTEXT');
    });

    it('should include moment description', () => {
      const message = buildComposeMomentRefPromptUserMessage(mockInput);
      expect(message).toContain('Todd tumbles through the treehouse hatch');
      expect(message).toContain('SCENE TO ILLUSTRATE');
    });

    it('should include TRANSFER elements with visual descriptions', () => {
      const message = buildComposeMomentRefPromptUserMessage(mockInput);
      expect(message).toContain('ELEMENTS TO TRANSFER');
      expect(message).toContain('pink fluffy slipper');
      expect(message).toContain('soft fabric texture');
      expect(message).toContain('warm lantern');
      expect(message).toContain('brass lantern');
    });

    it('should include EXCLUDE elements by name', () => {
      const message = buildComposeMomentRefPromptUserMessage(mockInput);
      expect(message).toContain('ELEMENTS TO EXCLUDE');
      expect(message).toContain('blue curtain');
    });

    it('should include character names and visual descriptions', () => {
      const message = buildComposeMomentRefPromptUserMessage(mockInput);
      expect(message).toContain('"Todd"');
      expect(message).toContain('small fluffy rabbit');
    });

    it('should include optional visual elements', () => {
      const message = buildComposeMomentRefPromptUserMessage(mockInput);
      expect(message).toContain('treehouse interior');
    });

    it('should include optional mood', () => {
      const message = buildComposeMomentRefPromptUserMessage(mockInput);
      expect(message).toContain('surprise and warmth');
    });

    it('should include optional story title', () => {
      const message = buildComposeMomentRefPromptUserMessage(mockInput);
      expect(message).toContain('Todd and the Treehouse');
    });

    it('should include JSON response format instruction', () => {
      const message = buildComposeMomentRefPromptUserMessage(mockInput);
      expect(message).toContain('"prompt"');
      expect(message).toContain('"mentionedCharacters"');
    });

    it('should handle empty selectedElements', () => {
      const input = { ...mockInput, selectedElements: [] };
      const message = buildComposeMomentRefPromptUserMessage(input);
      expect(message).toContain('None — compose entirely from the scene description');
    });

    it('should handle empty deselectedElements', () => {
      const input = { ...mockInput, deselectedElements: [] };
      const message = buildComposeMomentRefPromptUserMessage(input);
      expect(message).toContain('ELEMENTS TO EXCLUDE');
      expect(message).toContain('None.');
    });

    it('should handle no characters', () => {
      const input = { ...mockInput, characters: [] };
      const message = buildComposeMomentRefPromptUserMessage(input);
      expect(message).toContain('No named characters in this scene');
    });

    it('should handle missing optional fields', () => {
      const minimalInput: ComposeMomentRefPromptInput = {
        sectionText: 'Chapter content here.',
        momentDescription: 'A beautiful sunset scene.',
        selectedElements: [],
        deselectedElements: [],
        characters: [],
      };
      const message = buildComposeMomentRefPromptUserMessage(minimalInput);
      expect(message).toContain('Chapter content here');
      expect(message).toContain('A beautiful sunset scene');
      // Should NOT contain optional sections
      expect(message).not.toContain('VISUAL ELEMENTS');
      expect(message).not.toContain('MOOD/ATMOSPHERE');
    });
  });
});
