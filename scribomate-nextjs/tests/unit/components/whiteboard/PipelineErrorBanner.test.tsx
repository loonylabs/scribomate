// @vitest-environment jsdom
// @ts-nocheck — focused on rendering behavior, not full type-checking
/**
 * Regression test for the failed-pipeline error banner + retry CTAs in the
 * Whiteboard sidepanel.
 *
 * Bug this catches:
 *   The first iteration of the failed-pipeline UX gated the
 *   "Abschnitte erneut erstellen" CTA on `whiteboardStory?.concept`, which
 *   is `undefined` whenever sections are missing — exactly the scenario the
 *   retry path targets. The CTA would never render, defeating the whole
 *   retry feature.
 *
 *   Fixed by switching the gate to `hasGeneratedConcept` (sourced from
 *   `book_data.book.whiteboardStoryConfig.generatedAt`).
 *
 * These tests assert the rendering rules directly so the gate can't
 * silently regress to the broken shape again.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { WhiteboardSidepanelContent } from '@/components/whiteboard/WhiteboardSidepanelContent';

// Mock translations — default-string passthrough so we can findByText on
// the German default values used in the component.
vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({ t: (_key: string, def: string) => def }),
}));

vi.mock('./ReadinessIndicator', () => ({
  ReadinessIndicator: () => <div data-testid="readiness-indicator">Readiness</div>,
}));

vi.mock('./WhiteboardStoryFlow', () => ({
  ConceptDetailDialog: () => null,
}));

vi.mock('./BlurbPanel', () => ({
  BlurbPanel: () => <div data-testid="blurb-panel">Blurb</div>,
}));

const RETRY_LABEL = 'Abschnitte erneut erstellen';
const RESTART_LABEL = 'Von vorne beginnen';
const ERROR_TITLE = 'Story-Erstellung fehlgeschlagen';

function buildErroredProgress(overrides = {}) {
  return {
    status: 'ERROR',
    currentPhase: 'section-writing',
    progressPercent: 95,
    phaseResults: {
      init: { phase: 'init', status: 'success', durationMs: 0 },
      story: { phase: 'story', status: 'success', durationMs: 0 },
      'section-writing': {
        phase: 'section-writing',
        status: 'error',
        durationMs: 0,
        error: 'spawn child rejected: Parent reservation exhausted (have 241, need 2400)',
      },
    },
    warnings: [],
    ...overrides,
  };
}

function renderSidepanel(extras = {}) {
  // The error banner lives inside the "Buch erstellen" EditorialSection,
  // which only renders when at least one AutoPilot entry-point handler is
  // provided. Pass dummies so the section is mounted and the indicator
  // (with the banner) is reachable.
  return render(
    <WhiteboardSidepanelContent
      readinessScore={0}
      onExtract={() => {}}
      isAdmin={true}
      onDeleteConversation={() => {}}
      onStartOver={() => {}}
      onOpenDialogConfig={() => {}}
      onOpenFullConfig={() => {}}
      onOpenStoryOnlyConfig={() => {}}
      onRetrySectionsOnly={vi.fn()}
      onRestartFromScratch={vi.fn()}
      {...extras}
    />
  );
}

describe('WhiteboardSidepanelContent — failed-pipeline error banner', () => {
  it('shows BOTH retry CTAs when pipeline failed AND concept exists in book_data (the actual bug repro)', () => {
    // The exact scenario the original bug missed: failed pipeline left a
    // concept in book_data but 0 sections, so whiteboardStory.status='idle'
    // and whiteboardStory.concept is undefined. Pre-fix the CTA was gated
    // on `whiteboardStory.concept` and never rendered.
    renderSidepanel({
      bookPipeline: {
        isRunning: false,
        progress: buildErroredProgress(),
      },
      whiteboardStory: { status: 'idle' },
      hasGeneratedConcept: true,
    });

    expect(screen.getByText(ERROR_TITLE)).toBeInTheDocument();
    expect(screen.getByText(RETRY_LABEL)).toBeInTheDocument();
    expect(screen.getByText(RESTART_LABEL)).toBeInTheDocument();
  });

  it('shows ONLY restart CTA when pipeline failed BEFORE writing the concept', () => {
    // Pipeline died at story phase → no concept in book_data → only
    // full-restart makes sense. Sections-only retry would crash because
    // the section-writing phase reads the concept from book_data.
    renderSidepanel({
      bookPipeline: {
        isRunning: false,
        progress: buildErroredProgress({
          currentPhase: 'story',
          phaseResults: {
            init: { phase: 'init', status: 'success', durationMs: 0 },
            story: {
              phase: 'story',
              status: 'error',
              durationMs: 0,
              error: 'concept extraction failed',
            },
          },
        }),
      },
      whiteboardStory: { status: 'idle' },
      hasGeneratedConcept: false,
    });

    expect(screen.getByText(ERROR_TITLE)).toBeInTheDocument();
    expect(screen.queryByText(RETRY_LABEL)).not.toBeInTheDocument();
    expect(screen.getByText(RESTART_LABEL)).toBeInTheDocument();
  });

  it('renders the original error message for debugging context', () => {
    const errorMsg = 'spawn child rejected: Parent reservation exhausted (have 241, need 2400)';
    renderSidepanel({
      bookPipeline: {
        isRunning: false,
        progress: buildErroredProgress(),
      },
      whiteboardStory: { status: 'idle' },
      hasGeneratedConcept: true,
    });

    expect(screen.getByText(errorMsg)).toBeInTheDocument();
  });

  it('does NOT show error banner when pipeline is running normally', () => {
    renderSidepanel({
      bookPipeline: {
        isRunning: true,
        progress: {
          status: 'PROCESSING',
          currentPhase: 'section-writing',
          progressPercent: 50,
          phaseResults: {},
          warnings: [],
        },
      },
      whiteboardStory: { status: 'idle' },
      hasGeneratedConcept: true,
    });

    expect(screen.queryByText(ERROR_TITLE)).not.toBeInTheDocument();
    expect(screen.queryByText(RETRY_LABEL)).not.toBeInTheDocument();
    expect(screen.queryByText(RESTART_LABEL)).not.toBeInTheDocument();
  });

  it('does NOT show error banner when no pipeline has run', () => {
    renderSidepanel({
      bookPipeline: undefined,
      whiteboardStory: { status: 'idle' },
      hasGeneratedConcept: false,
    });

    expect(screen.queryByText(ERROR_TITLE)).not.toBeInTheDocument();
    expect(screen.queryByText(RETRY_LABEL)).not.toBeInTheDocument();
    expect(screen.queryByText(RESTART_LABEL)).not.toBeInTheDocument();
  });

  it('regression: the retry CTA must NOT depend on whiteboardStory.concept', () => {
    // Belt-and-braces — even with `whiteboardStory.concept` deliberately
    // unset (the broken-fix scenario), the CTA renders as long as
    // `hasGeneratedConcept` is true. This freezes the contract: the gate
    // is `book_data.whiteboardStoryConfig`, not `whiteboardStory.concept`.
    renderSidepanel({
      bookPipeline: {
        isRunning: false,
        progress: buildErroredProgress(),
      },
      whiteboardStory: {
        status: 'idle',
        // concept intentionally undefined — pre-fix code would have hidden the CTA here
      },
      hasGeneratedConcept: true,
    });

    expect(screen.getByText(RETRY_LABEL)).toBeInTheDocument();
  });
});
