/**
 * Whiteboard Agent Mapper Tests (R42-Followup / Pattern B)
 *
 * Asserts the children-derived sub-phase counters that drive the
 * Whiteboard sidepanel's `PipelineProgressIndicator`. Specifically the
 * subPhaseProgress regression: prior to Pattern B the hook hardcoded
 * `null`, leaving the counter empty even though the children reflected
 * progress.
 */

import { describe, it, expect } from 'vitest';
import { whiteboardAgentMapper } from '@/lib/services/agent/whiteboardAgentMapper';
import type {
  PipelineChildRow,
  PipelineRow,
} from '@/lib/hooks/jobs/usePipelineJob';

const ISO_BASE = '2026-04-30T10:00:00.000Z';

function pipeline(overrides: Partial<PipelineRow> = {}): PipelineRow {
  return {
    id: 'pipe-1',
    status: 'running',
    kind: 'whiteboard-full',
    book_id: 'book-1',
    current_phase: 'init',
    sub_phase: null,
    progress_percent: 0,
    input_config: {
      options: {
        pipelineMode: 'full',
        conversationRounds: 4,
        sectionCount: 5,
      },
    },
    error_message: null,
    started_at: ISO_BASE,
    created_at: ISO_BASE,
    ...overrides,
  };
}

function child(
  overrides: Partial<PipelineChildRow> & {
    use_case: PipelineChildRow['use_case'];
    status: PipelineChildRow['status'];
  },
  createdAtOffsetMs = 0,
): PipelineChildRow {
  const created = new Date(
    Date.parse(ISO_BASE) + createdAtOffsetMs,
  ).toISOString();
  return {
    id: `c-${Math.random().toString(36).slice(2, 9)}`,
    model: null,
    credits_reserved: 0,
    credits_actual: null,
    error_message: null,
    completed_at: overrides.status === 'completed' ? created : null,
    started_at: created,
    created_at: created,
    ...overrides,
  };
}

describe('whiteboardAgentMapper', () => {
  it('returns empty ViewModel when pipeline-row not loaded', () => {
    const v = whiteboardAgentMapper({ pipeline: null, children: [] });
    expect(v.status).toBe('PENDING');
    expect(v.currentPhase).toBe('init');
    expect(v.subPhaseProgress).toBeNull();
    expect(v.phaseResults).toEqual({});
  });

  describe('status mapping', () => {
    it('maps pending → PENDING', () => {
      const v = whiteboardAgentMapper({ pipeline: pipeline({ status: 'pending' }), children: [] });
      expect(v.status).toBe('PENDING');
    });
    it('maps running → PROCESSING', () => {
      const v = whiteboardAgentMapper({ pipeline: pipeline({ status: 'running' }), children: [] });
      expect(v.status).toBe('PROCESSING');
    });
    it('maps completed → COMPLETED', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ status: 'completed', current_phase: 'done' }),
        children: [],
      });
      expect(v.status).toBe('COMPLETED');
    });
    it('maps failed → ERROR', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ status: 'failed', error_message: 'oops' }),
        children: [],
      });
      expect(v.status).toBe('ERROR');
    });
  });

  describe('conversation-round counter', () => {
    it('is null outside of story:conversation phase', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ current_phase: 'init', sub_phase: null }),
        children: [child({ use_case: 'whiteboard-chat', status: 'completed' })],
      });
      expect(v.subPhaseProgress).toBeNull();
    });

    it('shows current=1 the moment the first round starts (KEY FIX)', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ current_phase: 'story', sub_phase: 'conversation' }),
        children: [child({ use_case: 'whiteboard-chat', status: 'running' })],
      });
      expect(v.subPhaseProgress).toEqual({ current: 1, total: 4 });
    });

    it('counts completed + 1 running round as the current round', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ current_phase: 'story', sub_phase: 'conversation' }),
        children: [
          child({ use_case: 'whiteboard-chat', status: 'completed' }, 0),
          child({ use_case: 'whiteboard-chat', status: 'completed' }, 1000),
          child({ use_case: 'whiteboard-chat', status: 'running' }, 2000),
        ],
      });
      expect(v.subPhaseProgress).toEqual({ current: 3, total: 4 });
    });

    it('caps current at the expected total', () => {
      // Edge case: more children than expected (target-readiness early
      // exit means we may have FEWER rounds than configured, but we never
      // overshoot the displayed total).
      const v = whiteboardAgentMapper({
        pipeline: pipeline({
          current_phase: 'story',
          sub_phase: 'conversation',
          input_config: { options: { conversationRounds: 2 } },
        }),
        children: [
          child({ use_case: 'whiteboard-chat', status: 'completed' }, 0),
          child({ use_case: 'whiteboard-chat', status: 'completed' }, 1000),
          child({ use_case: 'whiteboard-chat', status: 'running' }, 2000),
        ],
      });
      expect(v.subPhaseProgress).toEqual({ current: 2, total: 2 });
    });
  });

  describe('section-writing counter', () => {
    it('does not leak section-children into the conversation counter', () => {
      // While we are still in story:conversation phase, an existing
      // section-child (e.g., from a prior failed run) must not move the
      // conversation counter forward. The counter only watches
      // whiteboard-chat children.
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ current_phase: 'story', sub_phase: 'conversation' }),
        children: [
          child({ use_case: 'whiteboard-chat', status: 'running' }, 0),
          child({ use_case: 'generate-whiteboard-story-section', status: 'pending' }, 1000),
        ],
      });
      expect(v.subPhaseProgress).toEqual({ current: 1, total: 4 });
    });

    it('shows current=1 when the first section starts', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ current_phase: 'section-writing' }),
        children: [
          child({ use_case: 'generate-whiteboard-story-section', status: 'running' }),
        ],
      });
      expect(v.subPhaseProgress).toEqual({ current: 1, total: 5 });
    });

    it('counts completed + 1 running section as current', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ current_phase: 'section-writing' }),
        children: [
          child({ use_case: 'generate-whiteboard-story-section', status: 'completed' }, 0),
          child({ use_case: 'generate-whiteboard-story-section', status: 'completed' }, 1000),
          child({ use_case: 'generate-whiteboard-story-section', status: 'running' }, 2000),
        ],
      });
      expect(v.subPhaseProgress).toEqual({ current: 3, total: 5 });
    });

    it('caps at total when all sections completed', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ current_phase: 'section-writing' }),
        children: Array.from({ length: 5 }, (_, i) =>
          child({ use_case: 'generate-whiteboard-story-section', status: 'completed' }, i * 1000),
        ),
      });
      expect(v.subPhaseProgress).toEqual({ current: 5, total: 5 });
    });

    it('uses inputConfig.options.sectionCount as the total', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({
          current_phase: 'section-writing',
          input_config: { options: { sectionCount: 3 } },
        }),
        children: [
          child({ use_case: 'generate-whiteboard-story-section', status: 'running' }),
        ],
      });
      expect(v.subPhaseProgress).toEqual({ current: 1, total: 3 });
    });
  });

  describe('phaseResults derivation', () => {
    it('marks earlier phases as success once we move past them', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ current_phase: 'section-writing' }),
        children: [],
      });
      expect(v.phaseResults['init']?.status).toBe('success');
      expect(v.phaseResults['story']?.status).toBe('success');
      expect(v.phaseResults['section-writing']).toBeUndefined();
    });

    it('marks every phase done when current_phase=done', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({ current_phase: 'done', status: 'completed' }),
        children: [],
      });
      expect(v.phaseResults['init']?.status).toBe('success');
      expect(v.phaseResults['story']?.status).toBe('success');
      expect(v.phaseResults['section-writing']?.status).toBe('success');
      expect(v.phaseResults['done']?.status).toBe('success');
    });

    it('records error on the current phase when pipeline failed', () => {
      const v = whiteboardAgentMapper({
        pipeline: pipeline({
          status: 'failed',
          current_phase: 'story',
          error_message: 'concept extraction died',
        }),
        children: [],
      });
      expect(v.phaseResults['story']?.status).toBe('error');
      expect(v.phaseResults['story']?.error).toBe('concept extraction died');
    });
  });

  it('passes through bookId, startedAt, progressPercent', () => {
    const v = whiteboardAgentMapper({
      pipeline: pipeline({
        book_id: 'book-XYZ',
        started_at: '2026-04-29T08:00:00.000Z',
        progress_percent: 42,
      }),
      children: [],
    });
    expect(v.bookId).toBe('book-XYZ');
    expect(v.startedAt).toBe('2026-04-29T08:00:00.000Z');
    expect(v.progressPercent).toBe(42);
  });
});
