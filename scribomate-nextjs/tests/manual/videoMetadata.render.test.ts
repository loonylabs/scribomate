// @vitest-environment node
/**
 * MANUAL — real Remotion render, minutes long. Not part of any suite.
 *
 *   npx vitest run tests/manual/videoMetadata.render.test.ts --testTimeout=900000
 *   (vitest.config includes only tests/unit|api|hooks — copy the file there to run it)
 *
 * Proves that the AI disclosure actually reaches the MP4, rather than only
 * being accepted as an option: bundles the compositions, renders a short
 * StoryVideo, and reads the tag back out of the produced file with ffmpeg.
 */

import { describe, it, expect } from 'vitest';
import { execFile } from 'child_process';
import { promisify } from 'util';
import ffmpegStatic from 'ffmpeg-static';
import { renderStoryVideo } from '@/lib/services/exports/storyVideoRender.service';
import { AI_DISCLOSURE_TEXT } from '@/lib/exports/aiDisclosure';

const execFileAsync = promisify(execFile);

describe('story video carries the AI disclosure', () => {
  it('writes the tag into the rendered MP4', async () => {
    const { outputPath } = await renderStoryVideo({
      jobId: `metadata-proof-${Date.now()}`,
      scenes: [],
      format: '16:9',
      totalDurationFrames: 30, // one second at 30fps
    } as Parameters<typeof renderStoryVideo>[0]);

    // ffmpeg prints container metadata to stderr on input inspection.
    const { stderr } = await execFileAsync(
      ffmpegStatic as string,
      ['-hide_banner', '-i', outputPath],
    ).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? '' }));

    expect(stderr).toContain(AI_DISCLOSURE_TEXT);
    console.log('Rendered file:', outputPath);
  });
});
