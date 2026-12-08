import { describe, it, expect } from 'vitest';
import {
  AFFINITY_TAGS,
  AFFINITY_TAGS_BY_GROUP,
  AFFINITY_TAGS_SET,
  TAGS_PER_CARD_MIN,
  TAGS_PER_CARD_MAX,
} from '@/lib/data/mira-cards/affinity-vocabulary';

describe('Mira Cards — affinity vocabulary integrity', () => {
  it('has exactly 30 tags', () => {
    expect(AFFINITY_TAGS).toHaveLength(30);
  });

  it('has no duplicate tags across groups', () => {
    const unique = new Set(AFFINITY_TAGS);
    expect(unique.size).toBe(AFFINITY_TAGS.length);
  });

  it('AFFINITY_TAGS_SET mirrors AFFINITY_TAGS', () => {
    expect(AFFINITY_TAGS_SET.size).toBe(AFFINITY_TAGS.length);
    for (const tag of AFFINITY_TAGS) {
      expect(AFFINITY_TAGS_SET.has(tag)).toBe(true);
    }
  });

  it('all tags are lowercase + free of whitespace', () => {
    for (const tag of AFFINITY_TAGS) {
      expect(tag).toBe(tag.toLowerCase());
      expect(tag).not.toMatch(/\s/);
      expect(tag.length).toBeGreaterThan(0);
    }
  });

  it('group totals sum to flat list length', () => {
    const sum =
      AFFINITY_TAGS_BY_GROUP.ort.length +
      AFFINITY_TAGS_BY_GROUP.atmosphaere.length +
      AFFINITY_TAGS_BY_GROUP.innenleben.length;
    expect(sum).toBe(AFFINITY_TAGS.length);
  });

  it('TAGS_PER_CARD bounds are sane', () => {
    expect(TAGS_PER_CARD_MIN).toBeGreaterThanOrEqual(1);
    expect(TAGS_PER_CARD_MAX).toBeGreaterThanOrEqual(TAGS_PER_CARD_MIN);
    expect(TAGS_PER_CARD_MAX).toBeLessThanOrEqual(AFFINITY_TAGS.length);
  });
});
