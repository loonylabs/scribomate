import { describe, it, expect } from 'vitest';
import type { TFunction } from 'i18next';
import { deriveAgentProgress } from '@/lib/services/agent/agentProgressView';
import type { AgentProgressViewModel } from '@/lib/services/agent/whiteboardAgentMapper';

// Echo-key t: returns the requested key verbatim, so phaseLabel assertions can
// prove the exact i18n key path is built (rather than just a fallback echo).
const t = ((key: string) => key) as unknown as TFunction;

function vm(overrides: Partial<AgentProgressViewModel>): AgentProgressViewModel {
  return {
    status: 'PROCESSING',
    currentPhase: 'story',
    subPhase: null,
    subPhaseProgress: null,
    progressPercent: 50,
    phaseResults: {},
    warnings: [],
    ...overrides,
  };
}

describe('deriveAgentProgress', () => {
  it('clamps percent into [2, 99]', () => {
    expect(deriveAgentProgress(vm({ progressPercent: 0 }), t).percent).toBe(2);
    expect(deriveAgentProgress(vm({ progressPercent: -10 }), t).percent).toBe(2);
    expect(deriveAgentProgress(vm({ progressPercent: 100 }), t).percent).toBe(99);
    expect(deriveAgentProgress(vm({ progressPercent: 50 }), t).percent).toBe(50);
  });

  it('builds sub-progress text only when a counter is present', () => {
    expect(deriveAgentProgress(vm({ subPhaseProgress: null }), t).subProgressText).toBeNull();
    expect(
      deriveAgentProgress(vm({ subPhaseProgress: { current: 3, total: 12 } }), t).subProgressText,
    ).toBe('3/12');
  });

  it('resolves the phase label via the phaseNames i18n key path', () => {
    expect(deriveAgentProgress(vm({ currentPhase: 'section-writing' }), t).phaseLabel).toBe(
      'whiteboard.pipeline.phaseNames.section-writing',
    );
    expect(deriveAgentProgress(vm({ currentPhase: 'init' }), t).phaseLabel).toBe(
      'whiteboard.pipeline.phaseNames.init',
    );
  });

  it('honours a custom phase-label prefix (e.g. Mira)', () => {
    expect(
      deriveAgentProgress(vm({ currentPhase: 'story' }), t, 'miraCards.pipeline.phaseNames')
        .phaseLabel,
    ).toBe('miraCards.pipeline.phaseNames.story');
  });
});
