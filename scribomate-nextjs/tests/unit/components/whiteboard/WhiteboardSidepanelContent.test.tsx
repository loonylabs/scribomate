// @vitest-environment jsdom
// @ts-nocheck - DriftNotificationState type mismatch
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WhiteboardSidepanelContent } from '@/components/whiteboard/WhiteboardSidepanelContent';
import React from 'react';

// Mock translations
vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({ t: (key: string, def: string) => def }),
}));

// Mock child components
vi.mock('./ReadinessIndicator', () => ({
  ReadinessIndicator: () => <div data-testid="readiness-indicator">Readiness</div>,
}));

vi.mock('./WhiteboardStoryFlow', () => ({
  ConceptDetailDialog: () => null,
}));

vi.mock('./BlurbPanel', () => ({
  BlurbPanel: () => <div data-testid="blurb-panel">Blurb</div>,
}));

describe('WhiteboardSidepanelContent', () => {
  it('should apply font-serif to EditorialSection titles', () => {
    render(
      <WhiteboardSidepanelContent
        readinessScore={0}
        onExtract={() => {}}
        isAdmin={true}
        onDeleteConversation={() => {}}
        onStartOver={() => {}}
      />
    );

    // Get "Buch erstellen" title (default label from t() mock)
    const title = screen.getByText('Buch erstellen');
    expect(title).toHaveClass('font-serif');
    expect(title).toHaveClass('font-medium');
  });
});
