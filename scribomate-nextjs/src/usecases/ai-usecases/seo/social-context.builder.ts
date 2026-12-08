/**
 * Shared context builder for the social-platform SEO UseCases
 * (TikTok + Instagram). Both platforms need the same compact summary of the
 * book — title, premise, audience, channel — to produce a short hook + caption
 * with subtle story reference.
 */
import type { Locale } from '@/lib/ai/schemas/types';

export interface SocialSeoInput {
  /** Book title (used as the strongest story-reference signal) */
  bookTitle: string;
  /** Genre / audience / setting in human-readable form (each optional) */
  genre?: string;
  setting?: string;
  audience?: string;
  /** Story premise / one-paragraph pitch (from concept or plot) */
  storyPremise?: string;
  /** Main characters with brief descriptions */
  characters?: string[];
  /** Channel/brand name (e.g. "Scribomate Kids"), used in CTA framing */
  channelName?: string;
  /** Target age group, e.g. "4-6" — appears in caption when present */
  targetAgeGroup?: string;
}

/**
 * Build the BUCH-INFORMATIONEN block shared by the social UseCases.
 *
 * Skips empty fields automatically so the resulting block doesn't have
 * blank lines that the LLM might over-interpret.
 */
export function buildSocialContextBlock(input: SocialSeoInput, locale: Locale): string {
  const lines: Array<[string, string | undefined]> =
    locale === 'de'
      ? [
          ['Titel', input.bookTitle],
          ['Genre', input.genre],
          ['Setting', input.setting],
          ['Zielgruppe', input.audience],
          ['Altersgruppe', input.targetAgeGroup ? `${input.targetAgeGroup} Jahre` : undefined],
          ['Kanal', input.channelName],
        ]
      : [
          ['Title', input.bookTitle],
          ['Genre', input.genre],
          ['Setting', input.setting],
          ['Audience', input.audience],
          ['Age group', input.targetAgeGroup ? `${input.targetAgeGroup} years` : undefined],
          ['Channel', input.channelName],
        ];

  const infoLines = lines
    .filter(([, value]) => value && value.trim().length > 0)
    .map(([label, value]) => `- ${label}: ${value}`)
    .join('\n');

  const charactersBlock = input.characters?.length
    ? (locale === 'de' ? '\nCHARAKTERE:\n' : '\nCHARACTERS:\n') +
      input.characters.map((c) => `- ${c}`).join('\n')
    : '';

  const premiseBlock = input.storyPremise
    ? (locale === 'de' ? '\nSTORY-INHALT:\n' : '\nSTORY CONTENT:\n') + input.storyPremise
    : '';

  const header = locale === 'de' ? 'BUCH-INFORMATIONEN:' : 'BOOK INFORMATION:';
  return `${header}\n${infoLines}${premiseBlock}${charactersBlock}`;
}
