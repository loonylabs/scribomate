/**
 * R42 / lj10 — CI-grep tests for the LLM Job refactor cleanup.
 *
 * Two checks:
 *   1. `setInterval` for job-status polling — the new pattern is `useJob`
 *      (Realtime, Subscribe-First, terminal-status auto-unsubscribe).
 *   2. `table: 'export_jobs'` — old broken Realtime subscription pattern
 *      (the table is `sys_jobs_export`; `useExportJobStatus` had this bug
 *       before it was deleted in lj10).
 *
 * The setInterval check is **whitelist-based** because lj10 left the
 * existing polling hooks in place — they get migrated piecewise to
 * `useJob` during lj11 cleanup. The whitelist is the *known set* as of
 * lj10. New polling sneaking in fails the test; an old polling hook
 * being deleted shrinks the whitelist.
 *
 * After lj11, the whitelist should contain ONLY genuine non-status
 * timer uses (rate-limit garbage-collect, animation playhead, etc.) —
 * i.e. the four legitimate cases listed in `LEGITIMATE_TIMER_FILES`.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { readSrcTree, relFilesWithLiteralIn, resolveSrcRoot, type SrcFile } from './_scanSrc';

const SRC_ROOT = resolveSrcRoot(__dirname);

/**
 * Files that legitimately use `setInterval` for non-job-status reasons.
 * These survive lj11 cleanup unchanged.
 */
const LEGITIMATE_TIMER_FILES: ReadonlyArray<string> = [
  // In-memory rate-limit garbage-collect (server-side singleton)
  'lib/rate-limit.ts',
  // Timeline editor playhead — animation timer, not status polling
  'components/shared/ExportStudio/TimelineEditor/components/Playhead.tsx',
  // Doc comment mentions `setInterval` to flag the OLD pattern that this
  // file replaces — runLLMJob uses Realtime + a single setTimeout safeguard.
  'lib/services/runLLMJob.ts',
  // Mira Cards wait-quote rotation — every 6s a new quote shows during the
  // running pipeline. Animation timer, not job-status polling (the actual
  // pipeline status is delivered via usePipelineJob Realtime). Forked from
  // the deleted SparkPipelineProgress (Mira replaced Story Spark 2026-05-26).
  'components/MiraCards/MiraPipelineProgress.tsx',
  // Adventure-build progress — same pattern as Story Spark: rotating
  // wait-quote ticker, pipeline status comes from usePipelineJob Realtime.
  'components/shared/ExportStudio/detail/AdventureBuildProgress.tsx',
  // Adventure mini-game components — UI timers (per-exchange countdown,
  // animation step reveal, pattern-watch). NOT job-status polling; these
  // components run entirely client-side and resolve via callback, not via
  // any sys_jobs_* table.
  'components/adventure/minigames/SimonSaysGame.tsx',
  'components/adventure/minigames/PendulumStrikeGame.tsx',
  'components/adventure/minigames/WireFixGame.tsx',
  'components/adventure/minigames/DeductionGame.tsx',
  'components/adventure/minigames/FrequencyScanGame.tsx',
  'components/adventure/minigames/InsultDuelGame.tsx',
  'components/adventure/minigames/SpellDuelGame.tsx',
  'components/adventure/minigames/WhisperListenGame.tsx',
  'components/adventure/minigames/PipeRoutingGame.tsx',
  'components/adventure/minigames/RuneTraceGame.tsx',
  'components/adventure/minigames/LockboxDialGame.tsx',
  // Adventure mini-game engines — these files mention "setInterval" in JSDoc
  // describing the UI timing contract; no actual setInterval call.
  'lib/services/adventure/minigames/simon-says/engine.ts',
  'lib/services/adventure/minigames/frequency-scan/types.ts',
  // Audio-player sleep timer — UI countdown, not job-status polling
  // (Story B — /listen player Spotify-style 15/30/60 min pause).
  'lib/hooks/listen/useSleepTimer.ts',
  // Mira Cards effect playground (not part of the public repository): its
  // sections used setInterval for animation timers (particle ticks, sparkle
  // revolutions, demo loops), not job-status polling. The entry stays so a
  // checkout that still has the folder passes; the path simply does not exist
  // here.
  'components/MiraCards/sandbox/Section10Elements.tsx',
  // Server-side cache sweepers. Both drop expired entries on a fixed interval,
  // are `unref()`'d so they never hold the process open, and are guarded
  // against duplicate registration under HMR. Neither reads a sys_jobs_* table
  // — nothing here is waiting for a status to change.
  'lib/services/oauth/oauthTokenStorage.service.ts',
  'lib/storage/internalProxyFileCache.ts',
];

/**
 * Files that currently use `setInterval` for job-status polling and
 * MUST migrate to `useJob<T>(jobId, '<table>')` by the end of lj11.
 *
 * This is a moving baseline: every entry should disappear when its
 * hook gets migrated. New entries are forbidden — they fail this test.
 *
 * Tracked as refactoring items:
 *   - useAgentProgress, useExportPipelines (R99 — agent polling)
 *   - export hooks (R51 — thumbnail polling, partially absorbed by lj10)
 *   - illustration hooks (R83 — front-end hook switch for lj06 routes)
 */
const KNOWN_POLLING_BASELINE: ReadonlyArray<string> = [
  // Agent
  'lib/hooks/agent/useAgentProgress.ts',
  // Whiteboard conversation save (in-page polling)
  'app/whiteboard/conversation/page.tsx',
  // Export hooks (thumbnail/PDF/audio/EPUB/story-video/karaoke/translation/teaser)
  'lib/hooks/exports/useExportThumbnail.ts',
  'lib/hooks/exports/useExportThumbnailCompose.ts',
  'lib/hooks/exports/useExportEPUB.ts',
  'lib/hooks/exports/useExportStoryVideo.ts',
  'lib/hooks/exports/useExportTeaserVideo.ts',
  'lib/hooks/exports/useKaraokeTimestamps.ts',
  'lib/hooks/exports/useBookTranslation.ts',
  'lib/hooks/useExportPDF.ts',
  'lib/hooks/useExportBookAudio.ts',
  'lib/hooks/useExportSectionAudio.ts',
  'lib/hooks/useMasterAudio.ts',
  // Illustration hooks (R83)
  'lib/hooks/illustration/useSectionImages.ts',
  'lib/hooks/illustration/useCharacterIllustrations.ts',
  // ExportStudio EpubCoverEditor — image preview poll
  'components/shared/ExportStudio/EpubEditor/EpubCoverEditor.tsx',
];

/** Combined accept-list — both legitimate timers and known polling baseline. */
const ACCEPTED_FILES: ReadonlySet<string> = new Set([
  ...LEGITIMATE_TIMER_FILES,
  ...KNOWN_POLLING_BASELINE,
]);

describe('CI Sanity: lj10 — No new polling, no old broken realtime', () => {
  // One walk of src/ for the whole file; each test searches the in-memory copy.
  let srcTree: SrcFile[] = [];
  beforeAll(() => {
    srcTree = readSrcTree(SRC_ROOT);
    // An empty read would let both "no hits" assertions pass vacuously.
    if (srcTree.length === 0) throw new Error(`No source files read from ${SRC_ROOT}`);
  });

  it('no setInterval outside the known whitelist (no NEW polling sneaking in)', () => {
    const hits = relFilesWithLiteralIn(srcTree, 'setInterval');
    const offenders = hits.filter((rel) => !ACCEPTED_FILES.has(rel)).sort();

    expect(
      offenders,
      'Found `setInterval` in files outside the lj10 whitelist. ' +
      'New polling-status loops must use `useJob` instead. ' +
      'If this is a legitimate non-polling timer, add the file to ' +
      'LEGITIMATE_TIMER_FILES in tests/unit/ci/no-polling-loops.test.ts.\n' +
      'Offenders:\n' + offenders.map((f) => `  - ${f}`).join('\n'),
    ).toEqual([]);
  });

  it('no Realtime subscription on the deleted `export_jobs` table', () => {
    // Bug pattern from the deleted useExportJobStatus hook (table never
    // existed under that name — actual table is sys_jobs_export).
    const hits = relFilesWithLiteralIn(srcTree, "table: 'export_jobs'");
    expect(
      hits,
      'Found broken Realtime subscription on `export_jobs` (use sys_jobs_export).',
    ).toEqual([]);
  });
});
