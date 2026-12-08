/**
 * AI disclosure written into exported media files.
 *
 * Exported files say in their own metadata that they were made with AI, so the
 * mark travels with the file. Audio and video get it here (the formats most
 * easily mistaken for a real recording); EPUB reuses the same text in its
 * package metadata. The visible notice in the Export Studio
 * (`exportStudio.aiDisclosure`) covers every format at the point of export.
 *
 * The text is bilingual and deliberately short: metadata fields are read by
 * players and file inspectors that give them little room, and the file may end
 * up anywhere. It is not translated per user — the file outlives the session
 * that produced it.
 */

/** Single source for the disclosure text. Keep it one line; some players truncate. */
export const AI_DISCLOSURE_TEXT =
  'Made with the help of AI (Scribomate). ' +
  'Mit Hilfe von KI erstellt.';

/**
 * ffmpeg arguments that write the disclosure into an output file.
 *
 * Must be placed BEFORE the output path in the argument array — ffmpeg applies
 * `-metadata` to the output that follows it.
 *
 * `-write_id3v2 1` is included because ffmpeg does not always write an ID3v2
 * tag for MP3 by default, and ID3v1 has no comment field long enough for this.
 */
export const AI_DISCLOSURE_FFMPEG_ARGS_MP3: readonly string[] = [
  '-write_id3v2',
  '1',
  '-metadata',
  `comment=${AI_DISCLOSURE_TEXT}`,
];

/**
 * Metadata for Remotion's `renderMedia({ metadata })` (available since 4.0.x).
 * Remotion passes these through to the muxer as container-level tags.
 */
export const AI_DISCLOSURE_VIDEO_METADATA: Record<string, string> = {
  comment: AI_DISCLOSURE_TEXT,
};
