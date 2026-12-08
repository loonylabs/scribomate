/**
 * The AI disclosure has to survive in two places that are easy to break by
 * accident: an ffmpeg argument array, where position decides which file the
 * tag lands on, and Remotion's renderMedia options.
 *
 * Verified by hand on 2026-08-06 that ffmpeg actually writes the tag with
 * these arguments and ffprobe reads it back:
 *   ffprobe -show_entries format_tags=comment
 *   → TAG:comment=<AI_DISCLOSURE_TEXT>
 * (the wording has changed since; the arguments have not).
 */

import { describe, it, expect } from 'vitest';
import {
  AI_DISCLOSURE_TEXT,
  AI_DISCLOSURE_FFMPEG_ARGS_MP3,
  AI_DISCLOSURE_VIDEO_METADATA,
} from '@/lib/exports/aiDisclosure';

describe('AI disclosure in exported files', () => {
  it('states the fact in both languages', () => {
    expect(AI_DISCLOSURE_TEXT).toMatch(/made with the help of AI/i);
    expect(AI_DISCLOSURE_TEXT).toMatch(/mit Hilfe von KI erstellt/i);
    expect(AI_DISCLOSURE_TEXT).toMatch(/Scribomate/);
  });

  it('stays on one line — players truncate at the first break', () => {
    expect(AI_DISCLOSURE_TEXT).not.toMatch(/[\r\n]/);
  });

  it('passes the text to ffmpeg as a comment tag', () => {
    const i = AI_DISCLOSURE_FFMPEG_ARGS_MP3.indexOf('-metadata');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(AI_DISCLOSURE_FFMPEG_ARGS_MP3[i + 1]).toBe(`comment=${AI_DISCLOSURE_TEXT}`);
  });

  it('requests an ID3v2 tag, since ID3v1 cannot hold a comment this long', () => {
    const i = AI_DISCLOSURE_FFMPEG_ARGS_MP3.indexOf('-write_id3v2');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(AI_DISCLOSURE_FFMPEG_ARGS_MP3[i + 1]).toBe('1');
  });

  it('carries no output path of its own', () => {
    // The args are spliced into a larger array in front of the output path.
    // A stray path here would silently redirect the encode.
    for (const arg of AI_DISCLOSURE_FFMPEG_ARGS_MP3) {
      expect(arg).not.toMatch(/\.(mp3|mp4|wav)$/i);
    }
  });

  it('gives Remotion the same text', () => {
    expect(AI_DISCLOSURE_VIDEO_METADATA.comment).toBe(AI_DISCLOSURE_TEXT);
  });
});
