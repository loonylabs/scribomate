/**
 * Remotion server-side entry point.
 *
 * Calls registerRoot() so that renderMedia() can find the compositions
 * in headless Chromium. The Player component in the browser does NOT use
 * this file — it imports StoryVideo directly.
 */

import { registerRoot } from 'remotion';
import { RemotionRoot } from './Root';

registerRoot(RemotionRoot);
