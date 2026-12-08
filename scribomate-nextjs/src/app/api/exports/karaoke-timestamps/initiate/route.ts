/**
 * POST /api/exports/karaoke-timestamps/initiate
 *
 * DISABLED — see featureFlags.ts (`karaokeEnabled`).
 *
 * The Whisper STT pipeline (`@huggingface/transformers` + ONNX models) was
 * removed to shrink the Docker image. Reactivation steps:
 *   1. `npm install @huggingface/transformers`
 *   2. Re-add the package to `next.config.ts` `serverExternalPackages`
 *   3. Restore `src/lib/services/whisper/` and `src/lib/services/stt/` from git history
 *   4. Restore the original handler body (also from git history)
 *   5. Set `karaokeEnabled.enabled = true` in `featureFlags.ts`
 */

import { NextResponse } from 'next/server';

export const POST = async () =>
  NextResponse.json(
    {
      success: false,
      error: 'KARAOKE_DISABLED',
      message: 'Karaoke timestamp generation is currently disabled.',
    },
    { status: 503 },
  );
