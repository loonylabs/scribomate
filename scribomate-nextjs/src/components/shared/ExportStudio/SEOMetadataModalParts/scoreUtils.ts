/**
 * TubeBuddy-aligned SEO score computation extracted from the original
 * SEOMetadataModal. Used only by `SeoYoutubeTab` — the YouTube tab is the
 * sole consumer of the score display in the multi-platform refactor.
 *
 * Thresholds were calibrated against the real TubeBuddy browser extension:
 * - Tags in Title: pass at 3+
 * - Tags in Description: pass at 6+
 * - Shared Tags (title & description): pass at 3+
 * - Tag Characters: linear fill 0..450 → full points; overflow above 500 scales down
 * - Title Words in Description: pass at 100% (all content words present)
 */

export interface SeoScoreResult {
  tagsInTitle: { pass: boolean; score: number; matched: number; total: number };
  tagsInDescription: { pass: boolean; score: number; matched: number; total: number };
  tagsInBoth: { pass: boolean; score: number; matched: number };
  tagCharacters: { pass: boolean; score: number; used: number; max: number };
  titleWordsInDescription: { pass: boolean; score: number; matched: number; total: number };
  totalScore: number;
  maxScore: number;
}

/** Stopwords excluded from title-word matching */
const STOPWORDS = new Set([
  // EN
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'is', 'it', 'by', 'with', 'as', 'from',
  // DE
  'der', 'die', 'das', 'ein', 'eine', 'und', 'oder', 'aber', 'in', 'im', 'an', 'am', 'auf', 'zu', 'für', 'von', 'ist', 'es', 'mit', 'als', 'aus',
]);

export function computeSeoScore(title: string, description: string, tags: string[]): SeoScoreResult {
  const titleLower = title.toLowerCase();
  const descLower = description.toLowerCase();
  const tagsLower = tags.map((t) => t.toLowerCase().trim()).filter(Boolean);

  // 1. Tags in Title — pass at 3+, proportional otherwise
  const tagsFoundInTitle = tagsLower.filter((tag) => titleLower.includes(tag));
  const tagsInTitleTarget = 3;
  const tagsInTitlePass = tagsFoundInTitle.length >= tagsInTitleTarget;
  const tagsInTitleScore = Math.round((Math.min(tagsFoundInTitle.length, tagsInTitleTarget) / tagsInTitleTarget) * 20);

  // 2. Tags in Description — pass at 6+, proportional otherwise
  const tagsFoundInDesc = tagsLower.filter((tag) => descLower.includes(tag));
  const tagsInDescTarget = 6;
  const tagsInDescPass = tagsFoundInDesc.length >= tagsInDescTarget;
  const tagsInDescScore = Math.round((Math.min(tagsFoundInDesc.length, tagsInDescTarget) / tagsInDescTarget) * 20);

  // 3. Shared Tags — pass at 3+, proportional otherwise
  const tagsInBoth = tagsLower.filter((tag) => titleLower.includes(tag) && descLower.includes(tag));
  const tagsInBothTarget = 3;
  const tagsInBothPass = tagsInBoth.length >= tagsInBothTarget;
  const tagsInBothScore = Math.round((Math.min(tagsInBoth.length, tagsInBothTarget) / tagsInBothTarget) * 20);

  // 4. Tag Characters — proportional fill of 500-char budget
  const tagCharsUsed = tags.join(',').length;
  const tagCharsTarget = 450;
  const tagCharsMax = 500;
  let tagCharsScore: number;
  if (tagCharsUsed === 0) {
    tagCharsScore = 0;
  } else if (tagCharsUsed > tagCharsMax) {
    tagCharsScore = Math.max(0, 20 - Math.round(((tagCharsUsed - tagCharsMax) / 10) * 4));
  } else if (tagCharsUsed >= tagCharsTarget) {
    tagCharsScore = 20;
  } else {
    tagCharsScore = Math.round((tagCharsUsed / tagCharsTarget) * 20);
  }
  const tagCharsPass = tagCharsUsed >= tagCharsTarget && tagCharsUsed <= tagCharsMax;

  // 5. Title Words in Description — every content word should appear
  const titleWords = titleLower
    .replace(/[^a-zA-Z0-9äöüßÄÖÜ\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
  const titleWordsInDesc = titleWords.filter((word) => descLower.includes(word));
  const titleWordRatio = titleWords.length > 0 ? titleWordsInDesc.length / titleWords.length : 0;
  const titleWordsPass = titleWordRatio >= 1.0;
  const titleWordsScore = Math.round(titleWordRatio * 20);

  return {
    tagsInTitle: { pass: tagsInTitlePass, score: tagsInTitleScore, matched: tagsFoundInTitle.length, total: tagsLower.length },
    tagsInDescription: { pass: tagsInDescPass, score: tagsInDescScore, matched: tagsFoundInDesc.length, total: tagsLower.length },
    tagsInBoth: { pass: tagsInBothPass, score: tagsInBothScore, matched: tagsInBoth.length },
    tagCharacters: { pass: tagCharsPass, score: Math.max(0, tagCharsScore), used: tagCharsUsed, max: tagCharsMax },
    titleWordsInDescription: { pass: titleWordsPass, score: titleWordsScore, matched: titleWordsInDesc.length, total: titleWords.length },
    totalScore: tagsInTitleScore + tagsInDescScore + tagsInBothScore + Math.max(0, tagCharsScore) + titleWordsScore,
    maxScore: 100,
  };
}
