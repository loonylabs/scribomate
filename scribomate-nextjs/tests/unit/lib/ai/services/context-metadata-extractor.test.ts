/**
 * Unit Tests for ContextMetadataExtractor
 *
 * Tests the extraction of metadata from BookContext for conditional prompt guidance.
 */

import { describe, it, expect } from 'vitest';
import { ContextMetadataExtractor } from '@/lib/ai/services/context-metadata-extractor';
import { BookContext } from '@/shared/utils/request-parser/data-extractor';

describe('ContextMetadataExtractor', () => {
  describe('extract()', () => {
    it('should return all false flags when bookContext is undefined', () => {
      const metadata = ContextMetadataExtractor.extract(undefined);

      expect(metadata).toEqual({
        hasGenre: false,
        hasSetting: false,
        hasPlot: false,
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      });
    });

    it('should return all false flags when bookContext is empty object', () => {
      const metadata = ContextMetadataExtractor.extract({} as BookContext);

      expect(metadata).toEqual({
        hasGenre: false,
        hasSetting: false,
        hasPlot: false,
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
        characterCount: 0,
      });
    });

    it('should detect genre when present', () => {
      const context: BookContext = {
        genre: { name: 'Fantasy', _id: '1', description: 'Magic and dragons' },
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasGenre).toBe(true);
      expect(metadata.hasSetting).toBe(false);
      expect(metadata.hasPlot).toBe(false);
      expect(metadata.hasCharacters).toBe(false);
    });

    it('should detect setting when present', () => {
      const context: BookContext = {
        setting: { name: 'Medieval Kingdom', _id: '1', description: 'Castle and forests' },
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasSetting).toBe(true);
      expect(metadata.hasGenre).toBe(false);
    });

    it('should detect plot when present', () => {
      const context: BookContext = {
        plot: { name: 'Hero Journey', _id: '1', description: 'Classic quest', keyMoments: [] },
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasPlot).toBe(true);
    });

    it('should detect characters when array has items', () => {
      const context: BookContext = {
        characters: [
          { name: 'Hero', _id: '1', description: 'Brave warrior', strengths: [], weaknesses: [] },
        ],
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasCharacters).toBe(true);
      expect(metadata.characterCount).toBe(1);
    });

    it('should return false for characters when array is empty', () => {
      const context: BookContext = {
        characters: [],
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasCharacters).toBe(false);
      expect(metadata.characterCount).toBe(0);
    });

    it('should count multiple characters correctly', () => {
      const context: BookContext = {
        characters: [
          { name: 'Hero', _id: '1', description: 'Warrior', strengths: [], weaknesses: [] },
          { name: 'Villain', _id: '2', description: 'Evil', strengths: [], weaknesses: [] },
          { name: 'Sidekick', _id: '3', description: 'Helper', strengths: [], weaknesses: [] },
        ],
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasCharacters).toBe(true);
      expect(metadata.characterCount).toBe(3);
    });

    it('should detect narrative when present', () => {
      const context: BookContext = {
        narrative: { name: 'First Person', _id: '1', description: 'I narrator' },
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasNarrative).toBe(true);
    });

    it('should detect style when present', () => {
      const context: BookContext = {
        style: { name: 'Poetic', _id: '1', description: 'Lyrical prose' },
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasStyle).toBe(true);
    });

    it('should detect audience when present', () => {
      const context: BookContext = {
        audience: { name: 'Young Adult', _id: '1', ageRange: '12-18', readingLevel: 'intermediate' },
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasAudience).toBe(true);
    });

    it('should detect multiple entities at once', () => {
      const context: BookContext = {
        genre: { name: 'Fantasy', _id: '1', description: 'Magic' },
        setting: { name: 'Medieval', _id: '2', description: 'Castles' },
        characters: [
          { name: 'Hero', _id: '3', description: 'Warrior', strengths: [], weaknesses: [] },
        ],
        plot: { name: 'Quest', _id: '4', description: 'Journey', keyMoments: [] },
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata.hasGenre).toBe(true);
      expect(metadata.hasSetting).toBe(true);
      expect(metadata.hasCharacters).toBe(true);
      expect(metadata.hasPlot).toBe(true);
      expect(metadata.characterCount).toBe(1);
    });

    it('should detect all entities when fully populated', () => {
      const context: BookContext = {
        genre: { name: 'Fantasy', _id: '1', description: 'Magic' },
        setting: { name: 'Medieval', _id: '2', description: 'Castles' },
        audience: { name: 'YA', _id: '3', ageRange: '12-18', readingLevel: 'intermediate' },
        plot: { name: 'Quest', _id: '4', description: 'Journey', keyMoments: [] },
        narrative: { name: 'First Person', _id: '5', description: 'I' },
        style: { name: 'Poetic', _id: '6', description: 'Lyrical' },
        characters: [
          { name: 'Hero', _id: '7', description: 'Warrior', strengths: [], weaknesses: [] },
          { name: 'Villain', _id: '8', description: 'Evil', strengths: [], weaknesses: [] },
        ],
      };

      const metadata = ContextMetadataExtractor.extract(context);

      expect(metadata).toEqual({
        hasGenre: true,
        hasSetting: true,
        hasPlot: true,
        hasCharacters: true,
        hasNarrative: true,
        hasStyle: true,
        hasAudience: true,
        characterCount: 2,
      });
    });
  });
});
