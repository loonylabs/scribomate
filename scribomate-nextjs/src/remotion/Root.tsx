/**
 * Remotion Root
 *
 * Registers compositions for different video formats.
 * Entry point for Remotion Studio and server-side rendering.
 */

import React from 'react';
import { Composition } from 'remotion';
import { StoryVideo } from './compositions/StoryVideo';
import { VIDEO_FORMATS, FPS } from './types';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="StoryVideo-16-9"
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        component={StoryVideo as any}
        durationInFrames={300}
        fps={FPS}
        width={VIDEO_FORMATS['16:9'].width}
        height={VIDEO_FORMATS['16:9'].height}
        defaultProps={{ scenes: [] }}
      />
      <Composition
        id="StoryVideo-9-16"
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        component={StoryVideo as any}
        durationInFrames={300}
        fps={FPS}
        width={VIDEO_FORMATS['9:16'].width}
        height={VIDEO_FORMATS['9:16'].height}
        defaultProps={{ scenes: [] }}
      />
    </>
  );
};
